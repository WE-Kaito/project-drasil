import { faLightbulb } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useId, useState } from 'react';
import { GlassDialog } from '../../../atoms/GlassDialog';
import { SegmentedControl } from '../../../molecules/SegmentedControl';
import { ManualCarousel } from './ManualCarousel';
import { MANUAL_TABS } from './manualContent';

/**
 * The manual (human 2026-11-15): a large `GlassDialog` with the tabs of `MANUAL_TABS` as a
 * `SegmentedControl` tab list and one screenshot carousel per tab (remounted per tab, so it
 * starts at the first slide).
 */
export function ManualDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const titleId = useId();
  const panelId = useId();
  const [tabId, setTabId] = useState(MANUAL_TABS[0]!.id);
  const tab = MANUAL_TABS.find((t) => t.id === tabId) ?? MANUAL_TABS[0]!;
  return (
    <GlassDialog
      open={open}
      onClose={onClose}
      labelledBy={titleId}
      size="lg"
      header={
        <h2 id={titleId} className="flex items-center gap-2 pl-2 text-base font-semibold">
          <FontAwesomeIcon icon={faLightbulb} aria-hidden className="text-[#fff3c4]" />
          Manual
        </h2>
      }
    >
      <div data-testid="manual-dialog" className="flex flex-col gap-3 p-1">
        <SegmentedControl
          label="Manual sections"
          options={MANUAL_TABS.map((t) => ({
            value: t.id,
            label: t.label,
            icon: t.icon,
            panelId,
          }))}
          value={tab.id}
          onChange={setTabId}
          className="self-center"
        />
        <div id={panelId} role="tabpanel" aria-label={tab.label}>
          <ManualCarousel key={tab.id} label={`${tab.label} screenshots`} slides={tab.slides} />
        </div>
      </div>
    </GlassDialog>
  );
}
