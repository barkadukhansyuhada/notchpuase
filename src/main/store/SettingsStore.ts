import Store from 'electron-store';
import { OVERLAY_POSITIONS, PRAYER_METHODS } from '../../shared/types';
import type { AppSettings, DeepPartial, OverlayPosition, PrayerMethod } from '../../shared/types';
import { DEFAULT_REMINDER_OFFSETS, normalizeReminderOffsets } from './reminderOffsets';

export const DEFAULT_SETTINGS: AppSettings = {
  location: {
    city: 'Surabaya',
    latitude: -7.2575,
    longitude: 112.7521,
    timezone: 'Asia/Jakarta',
  },
  calculationMethod: 'Kemenag',
  imsakOffsetMinutes: 10,
  fastingStartEvent: 'imsak',
  reminders: normalizeReminderOffsets(DEFAULT_REMINDER_OFFSETS),
  overlay: {
    enabled: true,
    followMouseDisplay: true,
    yOffset: 0,
    use24Hour: true,
    autoHideOutsideRamadan: false,
    // Beside the notch by default, so the browser address bar stays visible.
    position: 'right',
    // Estimate only: Electron exposes no notch rect. Tune in Settings
    // until the pill sits flush beside the notch.
    notchWidthPx: 220,
    notchGapPx: 8,
    xOffsetPx: 0,
    splitSegmentWidthPx: 210,
  },
  scheduleSync: {
    enabled: true,
    provider: 'kemenagMyQuran',
  },
  showHijriDate: true,
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function mergeDeep<T>(target: T, patch: DeepPartial<T>): T {
  if (!isPlainObject(target) || !isPlainObject(patch)) {
    return patch as T;
  }

  const output: Record<string, unknown> = { ...target } as Record<string, unknown>;
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) {
      continue;
    }

    const existingValue = output[key];
    output[key] =
      isPlainObject(existingValue) && isPlainObject(value)
        ? mergeDeep(existingValue, value)
        : value;
  }

  return output as T;
}

function sanitizeTimezone(timezone: string): string {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: timezone }).format(new Date());
    return timezone;
  } catch {
    return DEFAULT_SETTINGS.location.timezone;
  }
}

function sanitizePrayerMethod(method: PrayerMethod): PrayerMethod {
  return PRAYER_METHODS.includes(method) ? method : DEFAULT_SETTINGS.calculationMethod;
}

function sanitizeOverlayPosition(position: unknown): OverlayPosition {
  return typeof position === 'string' && (OVERLAY_POSITIONS as readonly string[]).includes(position)
    ? (position as OverlayPosition)
    : DEFAULT_SETTINGS.overlay.position;
}

function sanitizeNotchPx(value: unknown, fallback: number, min: number, max: number): number {
  const numeric =
    typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : fallback;
  return Math.max(min, Math.min(max, numeric));
}

function sanitizeSettings(input: AppSettings): AppSettings {
  return {
    ...input,
    location: {
      ...input.location,
      city: input.location.city.trim() || DEFAULT_SETTINGS.location.city,
      latitude: Math.max(-90, Math.min(90, input.location.latitude)),
      longitude: Math.max(-180, Math.min(180, input.location.longitude)),
      timezone: sanitizeTimezone(input.location.timezone),
    },
    calculationMethod: sanitizePrayerMethod(input.calculationMethod),
    imsakOffsetMinutes: Math.max(0, Math.min(90, Math.round(input.imsakOffsetMinutes))),
    reminders: normalizeReminderOffsets(input.reminders),
    overlay: {
      ...input.overlay,
      yOffset: Math.max(-64, Math.min(96, Math.round(input.overlay.yOffset))),
      position: sanitizeOverlayPosition(input.overlay.position),
      notchWidthPx: sanitizeNotchPx(
        input.overlay.notchWidthPx,
        DEFAULT_SETTINGS.overlay.notchWidthPx,
        120,
        320,
      ),
      notchGapPx: sanitizeNotchPx(
        input.overlay.notchGapPx,
        DEFAULT_SETTINGS.overlay.notchGapPx,
        0,
        64,
      ),
      xOffsetPx: sanitizeNotchPx(
        input.overlay.xOffsetPx,
        DEFAULT_SETTINGS.overlay.xOffsetPx,
        -320,
        320,
      ),
      splitSegmentWidthPx: sanitizeNotchPx(
        input.overlay.splitSegmentWidthPx,
        DEFAULT_SETTINGS.overlay.splitSegmentWidthPx,
        120,
        320,
      ),
    },
    scheduleSync: {
      enabled: Boolean(input.scheduleSync?.enabled),
      provider: 'kemenagMyQuran',
    },
  };
}

export class SettingsStore {
  private readonly store: Store<AppSettings>;

  constructor() {
    this.store = new Store<AppSettings>({
      name: 'settings',
      defaults: DEFAULT_SETTINGS,
      migrations: {
        '0.1.0': (migrationStore) => {
          if (!migrationStore.has('fastingStartEvent')) {
            migrationStore.set('fastingStartEvent', DEFAULT_SETTINGS.fastingStartEvent);
          }
          if (!migrationStore.has('overlay.autoHideOutsideRamadan')) {
            migrationStore.set(
              'overlay.autoHideOutsideRamadan',
              DEFAULT_SETTINGS.overlay.autoHideOutsideRamadan,
            );
          }
          if (!migrationStore.has('showHijriDate')) {
            migrationStore.set('showHijriDate', DEFAULT_SETTINGS.showHijriDate);
          }
        },
        '0.1.1': (migrationStore) => {
          const yOffset = migrationStore.get('overlay.yOffset');
          if (typeof yOffset === 'number' && Math.round(yOffset) === 6) {
            migrationStore.set('overlay.yOffset', DEFAULT_SETTINGS.overlay.yOffset);
          }
        },
        '0.2.0': (migrationStore) => {
          migrationStore.set(
            'reminders',
            normalizeReminderOffsets(migrationStore.get('reminders')),
          );
        },
        '0.2.1': (migrationStore) => {
          const currentMethod = migrationStore.get('calculationMethod');
          const timezone = migrationStore.get('location.timezone');
          const indonesiaTimezones = new Set(['Asia/Jakarta', 'Asia/Makassar', 'Asia/Jayapura']);

          if (
            (currentMethod === undefined || currentMethod === 'MWL') &&
            typeof timezone === 'string' &&
            indonesiaTimezones.has(timezone)
          ) {
            migrationStore.set('calculationMethod', 'Kemenag');
          }
        },
        '0.2.2': (migrationStore) => {
          if (!migrationStore.has('scheduleSync')) {
            migrationStore.set('scheduleSync', DEFAULT_SETTINGS.scheduleSync);
          }
        },
        '0.2.3': (migrationStore) => {
          if (!migrationStore.has('overlay.position')) {
            migrationStore.set('overlay.position', DEFAULT_SETTINGS.overlay.position);
          }
        },
        '0.2.4': (migrationStore) => {
          if (!migrationStore.has('overlay.notchWidthPx')) {
            migrationStore.set('overlay.notchWidthPx', DEFAULT_SETTINGS.overlay.notchWidthPx);
          }
          if (!migrationStore.has('overlay.notchGapPx')) {
            migrationStore.set('overlay.notchGapPx', DEFAULT_SETTINGS.overlay.notchGapPx);
          }
        },
        '0.2.5': (migrationStore) => {
          if (!migrationStore.has('overlay.notchWidthPx')) {
            migrationStore.set('overlay.notchWidthPx', DEFAULT_SETTINGS.overlay.notchWidthPx);
          }
          if (!migrationStore.has('overlay.notchGapPx')) {
            migrationStore.set('overlay.notchGapPx', DEFAULT_SETTINGS.overlay.notchGapPx);
          }
          if (!migrationStore.has('overlay.xOffsetPx')) {
            migrationStore.set('overlay.xOffsetPx', DEFAULT_SETTINGS.overlay.xOffsetPx);
          }
        },
        '0.2.6': (migrationStore) => {
          if (!migrationStore.has('overlay.notchWidthPx')) {
            migrationStore.set('overlay.notchWidthPx', DEFAULT_SETTINGS.overlay.notchWidthPx);
          }
          if (!migrationStore.has('overlay.notchGapPx')) {
            migrationStore.set('overlay.notchGapPx', DEFAULT_SETTINGS.overlay.notchGapPx);
          }
          if (!migrationStore.has('overlay.xOffsetPx')) {
            migrationStore.set('overlay.xOffsetPx', DEFAULT_SETTINGS.overlay.xOffsetPx);
          }
          if (!migrationStore.has('overlay.splitSegmentWidthPx')) {
            migrationStore.set(
              'overlay.splitSegmentWidthPx',
              DEFAULT_SETTINGS.overlay.splitSegmentWidthPx,
            );
          }
        },
      },
    });

    this.store.store = sanitizeSettings(this.store.store);
  }

  public get(): AppSettings {
    return sanitizeSettings(this.store.store);
  }

  public update(patch: DeepPartial<AppSettings>): AppSettings {
    const merged = mergeDeep(this.get(), patch);
    const sanitized = sanitizeSettings(merged);
    this.store.store = sanitized;
    return sanitized;
  }

  public replace(next: AppSettings): AppSettings {
    const sanitized = sanitizeSettings(next);
    this.store.store = sanitized;
    return sanitized;
  }

  public subscribe(listener: (settings: AppSettings) => void): () => void {
    return this.store.onDidAnyChange((newValue) => {
      listener(sanitizeSettings(newValue as AppSettings));
    });
  }
}
