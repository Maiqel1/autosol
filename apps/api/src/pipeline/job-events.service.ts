import { Injectable } from "@nestjs/common";
import type { JobEvent } from "@study/shared";
import { filter, map, Subject, type Observable } from "rxjs";

@Injectable()
export class JobEventsService {
  private readonly events = new Subject<{ jobId: string; event: JobEvent }>();

  emit(jobId: string, event: JobEvent): void {
    this.events.next({ jobId, event });
  }

  stream(jobId: string): Observable<JobEvent> {
    return this.events.pipe(
      filter((e) => e.jobId === jobId),
      map((e) => e.event),
    );
  }
}
