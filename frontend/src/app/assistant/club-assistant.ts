import { HttpClient } from '@angular/common/http';
import { Component, ElementRef, computed, effect, inject, signal, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { catchError, filter, firstValueFrom, map, of } from 'rxjs';
import { errorMessage } from '../core/api.interceptor';
import { SessionService } from '../core/session.service';
import { Action, Candidate, Context, FetchJSON, Reply, SUGGESTIONS, dayLabel, durationLabel, formatEuros, respond } from './engine';
import { Parsed, clubMinutes, minutesToHHMM } from './parser';

const STORAGE_KEY = 'pw-assistant';
const HOLD_MINUTES = 30;

interface ChatMessage {
  from: 'bot' | 'user';
  text?: string;
  slots?: Candidate[];
  actions?: Action[];
  confirm?: Candidate;
  done?: boolean;
}

interface SavedState {
  messages: ChatMessage[];
  context: Context;
  open: boolean;
}

/** Respuesta de /api/assistant/chat (la IA interpreta el mensaje). */
interface AiReply {
  intent: string;
  answer?: string;
  date?: string;
  time?: string;
  from?: string;
  to?: string;
  duration?: number;
  out_of_hours?: boolean;
}

const WELCOME: ChatMessage = {
  from: 'bot',
  text: 'Hola. Dime qué día y a qué hora quieres jugar y te enseño las pistas libres. Por ejemplo: "mañana a las 19h, 1 hora".',
  actions: SUGGESTIONS,
};

function loadState(): SavedState {
  try {
    const saved = JSON.parse(sessionStorage.getItem(STORAGE_KEY) || 'null');
    if (saved && Array.isArray(saved.messages)) return saved;
  } catch {
    /* estado corrupto: empezamos de cero */
  }
  return { messages: [WELCOME], context: {}, open: false };
}

/** Fecha y hora locales del jugador, sin pasar a UTC. */
function localNow(): string {
  const d = new Date();
  const p = (n: number) => `${n}`.padStart(2, '0');
  const days = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  return `${days[d.getDay()]} ${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** Convierte la interpretación de la IA al formato del motor. */
function fromServer(p: AiReply, text: string): Parsed {
  return {
    intent: p.intent || 'unknown',
    date: p.date || null,
    time: p.time ? clubMinutes(p.time) : null,
    from: p.from ? clubMinutes(p.from) : null,
    to: p.to ? clubMinutes(p.to) : null,
    duration: p.duration === 60 || p.duration === 90 ? p.duration : null,
    outOfHours: Boolean(p.out_of_hours),
    asksPrice: false,
    text: (text || '').toLowerCase(),
  };
}

/** Chat flotante para reservar pista hablando ("mañana a las 19h, 1 hora"). */
@Component({
  selector: 'app-club-assistant',
  templateUrl: './club-assistant.html',
  host: { '(window:keydown.escape)': 'open.set(false)' },
})
export class ClubAssistant {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly session = inject(SessionService);

  private readonly initial = loadState();
  protected readonly open = signal(this.initial.open);
  protected readonly messages = signal<ChatMessage[]>(this.initial.messages);
  private readonly context = signal<Context>(this.initial.context);
  protected readonly input = signal('');
  protected readonly busy = signal(false);
  private readonly aiMode = toSignal(
    this.http.get<{ ai_enabled?: boolean }>('/api/assistant/config').pipe(
      map((d) => Boolean(d?.ai_enabled)),
      catchError(() => of(false)),
    ),
    { initialValue: false },
  );

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );
  /** En la parrilla de reservas el botón sube para no tapar la barra de pago. */
  protected readonly raised = computed(() => this.url().startsWith('/courts'));

  private readonly list = viewChild<ElementRef<HTMLElement>>('list');
  private readonly inputEl = viewChild<ElementRef<HTMLInputElement>>('inputEl');

  protected readonly dayLabel = dayLabel;
  protected readonly durationLabel = durationLabel;
  protected readonly euros = formatEuros;

  /** El motor pide datos con esta función; aquí se hace con HttpClient. */
  private readonly fetchJSON: FetchJSON = (path) => firstValueFrom(this.http.get<any>(path));

  constructor() {
    // Se guarda la conversación en sessionStorage (sobrevive a ir al login y volver)
    effect(() => {
      sessionStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ messages: this.messages().slice(-40), context: this.context(), open: this.open() }),
      );
    });
    // Baja la lista al último mensaje
    effect(() => {
      this.messages();
      this.busy();
      const el = this.list()?.nativeElement;
      if (el) queueMicrotask(() => (el.scrollTop = el.scrollHeight));
    });
    effect(() => {
      if (this.open()) queueMicrotask(() => this.inputEl()?.nativeElement.focus());
    });
  }

  private push(...items: ChatMessage[]): void {
    this.messages.update((prev) => [...prev, ...items]);
  }

  private async interpretWithAI(text: string): Promise<AiReply> {
    const history = this.messages()
      .filter((m) => m.text)
      .slice(-8)
      .map((m) => ({ role: m.from === 'user' ? 'user' : 'assistant', content: m.text }));
    const lastQuery = this.context().lastQuery;
    const readable = lastQuery
      ? {
          date: lastQuery.date,
          time: lastQuery.time != null ? minutesToHHMM(lastQuery.time) : null,
          from: lastQuery.from != null ? minutesToHHMM(lastQuery.from) : null,
          to: lastQuery.to != null ? minutesToHHMM(lastQuery.to) : null,
          duration: lastQuery.duration,
        }
      : null;
    return firstValueFrom(
      this.http.post<AiReply>('/api/assistant/chat', { message: text, history, now: localNow(), last_query: readable }),
    );
  }

  async send(raw?: string): Promise<void> {
    const text = (raw ?? this.input()).trim();
    if (!text || this.busy()) return;
    this.input.set('');
    this.push({ from: 'user', text });
    this.busy.set(true);
    const context = this.context();
    try {
      let reply: Reply | null = null;
      if (this.aiMode()) {
        try {
          const ai = await this.interpretWithAI(text);
          const parsed = fromServer(ai, text);
          if (ai.intent !== 'booking' && ai.answer) {
            const extra = await respond(text, context, this.fetchJSON, new Date(), parsed);
            reply = { text: ai.answer, actions: extra.actions, context };
          } else {
            reply = await respond(text, context, this.fetchJSON, new Date(), parsed);
          }
        } catch {
          reply = null; // si falla la IA seguimos con el modo simulado
        }
      }
      reply ??= await respond(text, context, this.fetchJSON, new Date());
      if (reply.context) this.context.set(reply.context);
      this.push({ from: 'bot', text: reply.text, slots: reply.slots, actions: reply.actions });
    } finally {
      this.busy.set(false);
    }
  }

  chooseSlot(slot: Candidate): void {
    this.push({ from: 'user', text: `${slot.court_name}, ${slot.start_time}–${slot.end_time}` });
    this.push({ from: 'bot', confirm: slot });
  }

  async confirmBooking(slot: Candidate, index: number): Promise<void> {
    if (!this.session.isLoggedIn()) {
      this.push({
        from: 'bot',
        text: 'Para reservar y pagar necesitas iniciar sesión. Tu conversación se queda guardada: vuelve aquí cuando entres.',
        actions: [
          { type: 'navigate', label: 'Iniciar sesión', to: '/login' },
          { type: 'navigate', label: 'Crear cuenta', to: '/register' },
        ],
      });
      return;
    }
    this.busy.set(true);
    try {
      const data = await firstValueFrom(
        this.http.post<{ checkout_url?: string }>('/api/court-reservations', {
          court_id: slot.court_id,
          date: slot.date,
          start_time: slot.start_time,
          end_time: slot.end_time,
        }),
      );
      if (!data.checkout_url) throw new Error('No se pudo iniciar el pago');
      this.messages.update((prev) => prev.map((m, i) => (i === index ? { ...m, done: true } : m)));
      this.push({
        from: 'bot',
        text: `Te guardo la ${slot.court_name} ${HOLD_MINUTES} minutos mientras pagas. La reserva se confirma cuando se completa el pago.`,
      });
      this.goToCheckout(data.checkout_url);
    } catch (e) {
      this.push({
        from: 'bot',
        text: `${errorMessage(e, 'No se pudo iniciar la reserva').replace(/\.$/, '')}. Si alguien acaba de cogerla, te busco otra hora.`,
        actions: [{ type: 'say', label: 'Buscar otra', text: '¿Y a otra hora?' }],
      });
    } finally {
      this.busy.set(false);
    }
  }

  /** Stripe es otra web; en local o en la vista previa la URL es de esta misma web. */
  private goToCheckout(url: string): void {
    this.open.set(false); // al volver del pago se ve la confirmación sin el chat encima
    const origin = window.location.origin;
    if (url.startsWith('/') || url.startsWith(origin)) {
      this.router.navigateByUrl(url.startsWith(origin) ? url.slice(origin.length) : url);
    } else {
      window.location.assign(url);
    }
  }

  runAction(action: Action): void {
    if (action.type === 'say') this.send(action.text);
    if (action.type === 'navigate') {
      this.router.navigateByUrl(action.to);
      if (window.matchMedia('(max-width: 575px)').matches) this.open.set(false);
    }
    if (action.type === 'link') window.open(action.href, action.href.startsWith('tel:') ? '_self' : '_blank', 'noopener');
  }

  submit(event: Event): void {
    event.preventDefault();
    this.send();
  }
}
