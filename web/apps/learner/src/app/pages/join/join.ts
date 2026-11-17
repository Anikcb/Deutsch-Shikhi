import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Icon } from '../../shared/icon';

type Mode = 'signup' | 'login';

/** Sign-up and log-in, styled as a boarding pass. Accounts arrive with the Identity service. */
@Component({
  selector: 'ds-join',
  imports: [RouterLink, Icon],
  templateUrl: './join.html',
  styleUrl: './join.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Join {
  protected readonly mode = signal<Mode>('signup');
  protected readonly submitted = signal(false);

  protected setMode(mode: Mode): void {
    this.mode.set(mode);
    this.submitted.set(false);
  }

  protected submit(event: Event): void {
    event.preventDefault();
    this.submitted.set(true);
  }
}
