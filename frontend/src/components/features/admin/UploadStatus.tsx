import { cn } from '@/lib/utils';

/** The state of an uploaded custom card (ADR-091) as a small chip: amber pending, green approved. */
export function UploadStatus({ approved, className }: { approved: boolean; className?: string }) {
  return (
    <span
      data-testid="admin-upload-status"
      data-approved={approved}
      className={cn(
        'shrink-0 rounded bg-amber-300/15 px-1.5 py-0.5 text-[10px] leading-none font-semibold tracking-[1px] text-amber-200 uppercase data-[approved=true]:bg-emerald-300/10 data-[approved=true]:text-emerald-300',
        className,
      )}
    >
      {approved ? 'Approved' : 'Pending'}
    </span>
  );
}
