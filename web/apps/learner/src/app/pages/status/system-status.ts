import { afterNextRender, inject, signal } from '@angular/core';
import { SERVICE_NAMES, SystemStatusService } from '@deutsch-shikhi/shared/api';
import { StatusItem } from '@deutsch-shikhi/shared/ui';

/**
 * Checks every backend service through the gateway once the page is rendered
 * in the browser (not during server-side rendering).
 */
export function injectSystemStatus() {
  const statusService = inject(SystemStatusService);
  const items = signal<StatusItem[]>(
    SERVICE_NAMES.map((name) => ({ label: name, up: null })),
  );

  afterNextRender(() => {
    statusService.checkAll().subscribe((statuses) =>
      items.set(
        statuses.map((s) => ({
          label: s.name,
          up: s.up,
          detail: s.info ? `v${s.info.version.split('+')[0]}` : undefined,
        })),
      ),
    );
  });

  return items.asReadonly();
}
