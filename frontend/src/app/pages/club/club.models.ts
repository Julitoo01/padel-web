export interface GeneratedResult {
  text: string;
  mode?: 'ia' | string;
}

export interface OccupancyUnit {
  time: string;
  booked: number;
  free: number;
}

export interface DayStats {
  occupancy: number;
  bookings: number;
  revenue: number;
  booked_hours: number;
  capacity_hours: number;
  pending_payment: number;
  courts: number;
  by_unit: OccupancyUnit[];
  label?: string;
}

export interface WeakBlock {
  when: string;
  from: string;
  to: string;
  occupancy: number;
  promo: { title: string; offer: string };
}

export interface ClubSummary {
  today: DayStats;
  same_day_last_week?: DayStats & { label: string };
  weak_hours?: { mode: 'pattern' | string; blocks: WeakBlock[] };
}

export interface ReportBand {
  label: string;
  occupancy: number | null;
  revenue: number;
  free_hours: number;
  potential: number;
}

export interface ReportDay {
  date: string;
  label: string;
  short: string;
  revenue: number;
  bookings: number;
}

export interface ClubReportData {
  label: string;
  in_progress?: boolean;
  days_counted?: number;
  totals: { revenue: number; bookings: number; average_ticket: number; occupancy: number };
  previous: { revenue: number };
  weakest_band?: ReportBand | null;
  weakest_slots: { weekday: number; day: string; from: string; to: string; occupancy: number; promo: string }[];
  bands: ReportBand[];
  by_day: ReportDay[];
  previous_by_day?: ReportDay[];
  price_per_hour: number;
}

export interface CourtOption {
  id: number;
  name: string;
}
