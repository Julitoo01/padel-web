import { FormControl, FormGroup } from '@angular/forms';
import { passwordsMatch } from './register';

describe('validador passwordsMatch', () => {
  const form = (password: string, confirmPassword: string) =>
    new FormGroup({ password: new FormControl(password), confirmPassword: new FormControl(confirmPassword) }, passwordsMatch);

  it('da error si no coinciden', () => {
    expect(form('secreto', 'otra').hasError('passwordsMismatch')).toBe(true);
  });
  it('es válido si coinciden', () => {
    expect(form('secreto', 'secreto').hasError('passwordsMismatch')).toBe(false);
  });
});
