import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, forkJoin, map, of } from 'rxjs';

/** Backend services reachable through the gateway at /api/{name}. */
export const SERVICE_NAMES = [
  'identity',
  'content',
  'assessment',
  'learning',
  'media',
  'notification',
] as const;

export type ServiceName = (typeof SERVICE_NAMES)[number];

/** Response of GET /api/{service}/info. */
export interface ServiceInfo {
  service: string;
  version: string;
  environment: string;
}

export interface ServiceStatus {
  name: ServiceName;
  up: boolean;
  info?: ServiceInfo;
}

/** Asks every service for its info endpoint through the gateway. */
@Injectable({ providedIn: 'root' })
export class SystemStatusService {
  private readonly http = inject(HttpClient);

  checkAll(): Observable<ServiceStatus[]> {
    return forkJoin(SERVICE_NAMES.map((name) => this.check(name)));
  }

  check(name: ServiceName): Observable<ServiceStatus> {
    return this.http.get<ServiceInfo>(`/api/${name}/info`).pipe(
      map((info): ServiceStatus => ({ name, up: true, info })),
      catchError(() => of<ServiceStatus>({ name, up: false })),
    );
  }
}
