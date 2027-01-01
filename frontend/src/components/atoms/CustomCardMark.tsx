import { faScrewdriverWrench } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { cn } from '@/lib/utils';

/**
 * The custom-card mark (ADR-091, a wrench since ADR-096): a yellow (`--custom-card-mark`)
 * screwdriver + wrench on everything that shows a deck holding custom cards. Named for screen
 * readers by `label`.
 */
export function CustomCardMark({
  label = 'Contains custom cards',
  className,
  testId = 'custom-card-mark',
}: {
  label?: string;
  className?: string;
  testId?: string;
}) {
  return (
    <FontAwesomeIcon
      icon={faScrewdriverWrench}
      role="img"
      aria-label={label}
      aria-hidden={false}
      title={label}
      data-testid={testId}
      className={cn('shrink-0 text-[color:var(--custom-card-mark)]', className)}
    />
  );
}
