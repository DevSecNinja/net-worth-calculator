import { render, screen, waitFor } from '@testing-library/react';
import type { TooltipContentProps } from 'recharts';

import { catalogs, type MessageKey, type SupportedLocale } from '@/features/locale/catalog';

import {
  ChartDetailSurface,
  ClampedChartTooltipContent,
  chartDatumAtIndex,
  formatAllocationPercent,
  horizontalTooltipShift,
  localizedCompletenessLabel,
  localizedProjectionStatusLabel,
  localizedSourceLabel,
  type ChartTranslate,
} from './tooltip';

function translator(locale: SupportedLocale): ChartTranslate {
  return (key: MessageKey, variables = {}) =>
    Object.entries(variables).reduce(
      (message, [name, value]) => message.replaceAll(`{${name}}`, String(value)),
      catalogs[locale][key],
    );
}

describe('chart tooltip helpers', () => {
  it('does not select the first datum when the chart has no active index', () => {
    expect(chartDatumAtIndex(['first'], null)).toBeUndefined();
    expect(chartDatumAtIndex(['first'], undefined)).toBeUndefined();
  });

  it('uses Decimal arithmetic and locale-aware precision for allocation ratios', () => {
    expect(formatAllocationPercent('1', '3', 'en-US')).toBe('33.33%');
    expect(formatAllocationPercent('1', '3', 'nl-NL')).toBe('33,33%');
    expect(formatAllocationPercent('999999999999.99', '2999999999999.97', 'en-GB')).toBe('33.33%');
    expect(formatAllocationPercent('0', '0', 'nl-NL')).toBe('0%');
  });

  it.each([
    [{ left: -25, right: 175 }, 45],
    [{ left: 165, right: 373 }, -73],
    [{ left: 40, right: 240 }, 0],
  ])('clamps tooltip bounds to the visible chart scrollport', (tooltip, expectedShift) => {
    expect(horizontalTooltipShift(tooltip, { left: 20, right: 300 }, { left: 0, right: 320 })).toBe(
      expectedShift,
    );
  });

  it('uses the viewport edge when the chart scrollport extends beyond it', () => {
    expect(
      horizontalTooltipShift(
        { left: 165, right: 373 },
        { left: 20, right: 420 },
        { left: 0, right: 320 },
      ),
    ).toBe(-53);
  });

  it('re-clamps when Recharts moves the tooltip after measuring it', async () => {
    const bounds = (left: number, width: number) =>
      ({ left, right: left + width, top: 0, bottom: 100, width, height: 100 }) as DOMRect;
    const tooltipProps = {
      active: true,
      payload: [{ payload: { name: 'Property' } }],
      coordinate: { x: 40, y: 40 },
    } as unknown as TooltipContentProps;
    Object.defineProperty(document.documentElement, 'clientWidth', {
      configurable: true,
      value: 320,
    });
    try {
      const { container } = render(
        <div className="chart-card__visual">
          <div className="recharts-tooltip-wrapper" style={{ transform: 'translate(5px, 5px)' }}>
            <ClampedChartTooltipContent
              {...tooltipProps}
              buildDetail={() => ({ title: 'Property', rows: [] })}
            />
          </div>
        </div>,
      );
      const scrollport = container.querySelector<HTMLElement>('.chart-card__visual');
      const wrapper = container.querySelector<HTMLElement>('.recharts-tooltip-wrapper');
      const surface = screen.getByTestId('chart-tooltip').parentElement;
      if (!scrollport || !wrapper || !surface) throw new Error('Tooltip markup is missing.');
      scrollport.getBoundingClientRect = () => bounds(20, 280);
      surface.getBoundingClientRect = () =>
        bounds(20 + Number(/translate\((\d+)px/.exec(wrapper.style.transform)?.[1] ?? 0), 200);

      wrapper.style.transform = 'translate(150px, 5px)';

      await waitFor(() => expect(wrapper.style.translate).toBe('-70px 0'));
    } finally {
      Reflect.deleteProperty(document.documentElement, 'clientWidth');
    }
  });

  it.each([
    ['en-US', 'Carried forward', 'Incomplete', 'Paid off'],
    ['en-GB', 'Carried forward', 'Incomplete', 'Paid off'],
    ['nl-NL', 'Meegenomen', 'Onvolledig', 'Afgelost'],
  ] as const)('localizes source and status labels for %s', (locale, source, complete, status) => {
    const t = translator(locale);
    expect(localizedSourceLabel('carry-forward', t)).toBe(source);
    expect(localizedCompletenessLabel('incomplete', t)).toBe(complete);
    expect(localizedProjectionStatusLabel('paid-off', t)).toBe(status);
  });

  it('renders a compact detail grid with exact values, metadata, and long labels', () => {
    render(
      <ChartDetailSurface
        detail={{
          title: 'A very long custom retirement investment account category',
          rows: [
            {
              label: 'Value',
              value: '$498,999,999,999,995.01',
              meta: 'December 31, 2026 | Projected',
            },
          ],
        }}
      />,
    );

    expect(screen.getByTestId('chart-tooltip')).toHaveTextContent(
      'A very long custom retirement investment account category',
    );
    expect(screen.getByTestId('chart-tooltip')).toHaveTextContent('$498,999,999,999,995.01');
    expect(screen.getByTestId('chart-tooltip')).toHaveTextContent('December 31, 2026 | Projected');
  });
});
