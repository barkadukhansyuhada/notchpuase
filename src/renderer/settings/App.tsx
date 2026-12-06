import { useEffect, useMemo, useState } from 'react';
import type {
  AppSettings,
  CountryOption,
  DeepPartial,
  NotificationLogEntry,
  OverlayPosition,
  OverlaySnapshot,
  PrayerMethod,
} from '../../shared/types';
import { OVERLAY_POSITIONS, PRAYER_METHODS } from '../../shared/types';

const METHODS: PrayerMethod[] = [...PRAYER_METHODS];
const POSITION_LABELS: Record<OverlayPosition, string> = {
  right: 'Right side (beside the notch)',
  left: 'Left side (beside the notch)',
  center: 'Center (below the notch)',
  split: 'Split (two windows, either side of the notch)',
};
const FALLBACK_COUNTRIES: CountryOption[] = [{ name: 'Indonesia', code: 'ID' }];
const METHOD_LABELS: Record<PrayerMethod, string> = {
  Kemenag: 'Kemenag (Indonesia / SIHAT)',
  MWL: 'MWL',
  ISNA: 'ISNA',
  Egypt: 'Egypt',
  UmmAlQura: 'Umm Al-Qura',
  Karachi: 'Karachi',
};

interface FormState {
  countryName: string;
  countryCode: string;
  city: string;
  latitude: string;
  longitude: string;
  timezone: string;
  calculationMethod: PrayerMethod;
  imsakOffsetMinutes: string;
  fastingStartEvent: 'imsak' | 'fajr';
  remindersFajr: string;
  remindersDhuhr: string;
  remindersAsr: string;
  remindersMaghrib: string;
  remindersIsha: string;
  overlayEnabled: boolean;
  followMouseDisplay: boolean;
  yOffset: string;
  overlayPosition: OverlayPosition;
  notchWidthPx: string;
  notchGapPx: string;
  xOffsetPx: string;
  splitSegmentWidthPx: string;
  use24Hour: boolean;
  autoHideOutsideRamadan: boolean;
  scheduleSyncEnabled: boolean;
  showHijriDate: boolean;
}

function offsetsToString(offsets: number[]): string {
  return offsets.join(', ');
}

function parseOffsetString(value: string): number[] {
  const values = value
    .split(',')
    .map((part) => Number(part.trim()))
    .filter((offset) => Number.isFinite(offset));

  const deduped = new Set<number>();
  for (const entry of values) {
    deduped.add(Math.round(entry));
  }

  return [...deduped].sort((a, b) => a - b);
}

function parseNumericInput(value: string): number {
  const normalized = value.trim().replace(',', '.');
  return Number(normalized);
}

function formatCoordinate(value: number): string {
  return value.toFixed(5);
}

function normalizeCityList(values: string[]): string[] {
  const unique = new Set<string>();
  for (const value of values) {
    const trimmed = value.trim();
    if (trimmed.length > 0) {
      unique.add(trimmed);
    }
  }

  return [...unique].sort((left, right) =>
    left.localeCompare(right, 'en', { sensitivity: 'base' }),
  );
}

function inferCountryCodeFromTimezone(timezone: string): string | undefined {
  if (timezone === 'Asia/Jakarta' || timezone === 'Asia/Makassar' || timezone === 'Asia/Jayapura') {
    return 'ID';
  }

  return undefined;
}

function toFormState(settings: AppSettings, country: CountryOption | null): FormState {
  return {
    countryName: country?.name ?? '',
    countryCode: country?.code ?? '',
    city: settings.location.city,
    latitude: String(settings.location.latitude),
    longitude: String(settings.location.longitude),
    timezone: settings.location.timezone,
    calculationMethod: settings.calculationMethod,
    imsakOffsetMinutes: String(settings.imsakOffsetMinutes),
    fastingStartEvent: settings.fastingStartEvent,
    remindersFajr: offsetsToString(settings.reminders.fajr),
    remindersDhuhr: offsetsToString(settings.reminders.dhuhr),
    remindersAsr: offsetsToString(settings.reminders.asr),
    remindersMaghrib: offsetsToString(settings.reminders.maghrib),
    remindersIsha: offsetsToString(settings.reminders.isha),
    overlayEnabled: settings.overlay.enabled,
    followMouseDisplay: settings.overlay.followMouseDisplay,
    yOffset: String(settings.overlay.yOffset),
    overlayPosition: settings.overlay.position ?? 'right',
    notchWidthPx: String(settings.overlay.notchWidthPx ?? 220),
    notchGapPx: String(settings.overlay.notchGapPx ?? 8),
    xOffsetPx: String(settings.overlay.xOffsetPx ?? 0),
    splitSegmentWidthPx: String(settings.overlay.splitSegmentWidthPx ?? 210),
    use24Hour: settings.overlay.use24Hour,
    autoHideOutsideRamadan: settings.overlay.autoHideOutsideRamadan,
    scheduleSyncEnabled: settings.scheduleSync.enabled,
    showHijriDate: settings.showHijriDate,
  };
}

function toPatch(form: FormState): DeepPartial<AppSettings> {
  return {
    location: {
      city: form.city.trim(),
      latitude: parseNumericInput(form.latitude),
      longitude: parseNumericInput(form.longitude),
      timezone: form.timezone.trim(),
    },
    calculationMethod: form.calculationMethod,
    imsakOffsetMinutes: parseNumericInput(form.imsakOffsetMinutes),
    fastingStartEvent: form.fastingStartEvent,
    reminders: {
      fajr: parseOffsetString(form.remindersFajr),
      dhuhr: parseOffsetString(form.remindersDhuhr),
      asr: parseOffsetString(form.remindersAsr),
      maghrib: parseOffsetString(form.remindersMaghrib),
      isha: parseOffsetString(form.remindersIsha),
    },
    overlay: {
      enabled: form.overlayEnabled,
      followMouseDisplay: form.followMouseDisplay,
      yOffset: parseNumericInput(form.yOffset),
      position: form.overlayPosition,
      notchWidthPx: parseNumericInput(form.notchWidthPx),
      notchGapPx: parseNumericInput(form.notchGapPx),
      xOffsetPx: parseNumericInput(form.xOffsetPx),
      splitSegmentWidthPx: parseNumericInput(form.splitSegmentWidthPx),
      use24Hour: form.use24Hour,
      autoHideOutsideRamadan: form.autoHideOutsideRamadan,
    },
    scheduleSync: {
      enabled: form.scheduleSyncEnabled,
      provider: 'kemenagMyQuran',
    },
    showHijriDate: form.showHijriDate,
  };
}

function sourceLabel(snapshot: OverlaySnapshot): string {
  return snapshot.scheduleSource === 'kemenag-online'
    ? 'Sumber jadwal: Kemenag Online'
    : 'Sumber jadwal: Offline Lokal (fallback)';
}

function sortCountries(options: CountryOption[]): CountryOption[] {
  return [...options].sort((left, right) => {
    if (left.code === 'ID') {
      return -1;
    }
    if (right.code === 'ID') {
      return 1;
    }
    return left.name.localeCompare(right.name, 'en', { sensitivity: 'base' });
  });
}

export function SettingsApp() {
  const [form, setForm] = useState<FormState | null>(null);
  const [status, setStatus] = useState<string>('');
  const [error, setError] = useState<string>('');
  const [locationBusy, setLocationBusy] = useState<boolean>(false);
  const [countries, setCountries] = useState<CountryOption[]>([]);
  const [cities, setCities] = useState<string[]>([]);
  const [logs, setLogs] = useState<NotificationLogEntry[]>([]);
  const [positionBusy, setPositionBusy] = useState<boolean>(false);
  // Location as last loaded/saved, so Save only re-geocodes when the user
  // actually changed city/country — tweaking the overlay position must
  // never fail because a city name cannot be geocoded.
  const [loadedLocation, setLoadedLocation] = useState<{
    city: string;
    countryCode: string;
  } | null>(null);

  useEffect(() => {
    let disposed = false;

    const load = async () => {
      try {
        const [settings, notificationLog] = await Promise.all([
          window.puasaNotch.getSettings(),
          window.puasaNotch.getNotificationLog(),
        ]);

        if (disposed) {
          return;
        }

        setLogs(notificationLog);
        const inferredCountryCode =
          inferCountryCodeFromTimezone(settings.location.timezone) ?? 'ID';
        const inferredCountry =
          FALLBACK_COUNTRIES.find((entry) => entry.code === inferredCountryCode) ??
          FALLBACK_COUNTRIES[0];

        setForm(toFormState(settings, inferredCountry ?? null));

        let orderedCountries = [...FALLBACK_COUNTRIES];
        try {
          orderedCountries = sortCountries(await window.puasaNotch.listCountries());
        } catch (caughtError: unknown) {
          const message =
            caughtError instanceof Error
              ? caughtError.message
              : 'Gagal memuat daftar negara online, memakai fallback.';
          setError(message);
        }

        if (disposed) {
          return;
        }

        setCountries(orderedCountries);

        let selectedCountry =
          orderedCountries.find((entry) => entry.code === inferredCountryCode) ??
          orderedCountries.find((entry) => entry.code === 'ID') ??
          orderedCountries[0];

        if (!selectedCountry) {
          selectedCountry = inferredCountry ?? FALLBACK_COUNTRIES[0];
        }

        let cityOptions: string[] = [];
        if (selectedCountry) {
          try {
            cityOptions = normalizeCityList(
              await window.puasaNotch.listCities(selectedCountry.name),
            );
          } catch (caughtError: unknown) {
            const message =
              caughtError instanceof Error
                ? caughtError.message
                : `Gagal memuat kota untuk ${selectedCountry.name}.`;
            setError(message);
            cityOptions = settings.location.city ? [settings.location.city] : [];
          }
        }

        if (disposed) {
          return;
        }

        const selectedCity = cityOptions.includes(settings.location.city)
          ? settings.location.city
          : (cityOptions[0] ?? settings.location.city);

        setCities(cityOptions);
        setLoadedLocation({ city: selectedCity, countryCode: selectedCountry.code });
        setForm((prev) => {
          if (!prev) {
            return prev;
          }

          return {
            ...prev,
            countryCode: selectedCountry.code,
            countryName: selectedCountry.name,
            city: selectedCity,
          };
        });
      } catch (caughtError: unknown) {
        if (disposed) {
          return;
        }

        const message =
          caughtError instanceof Error ? caughtError.message : 'Failed to load settings';
        setError(message);
        setCountries([...FALLBACK_COUNTRIES]);
      }
    };

    void load();

    return () => {
      disposed = true;
    };
  }, []);

  const validationError = useMemo(() => {
    if (!form) {
      return '';
    }

    if (!form.countryCode) {
      return 'Pilih negara terlebih dahulu.';
    }

    if (!form.city.trim()) {
      return 'Pilih kota terlebih dahulu.';
    }

    const imsakOffset = parseNumericInput(form.imsakOffsetMinutes);
    if (!Number.isFinite(imsakOffset) || imsakOffset < 0 || imsakOffset > 90) {
      return 'Imsak offset must be between 0 and 90 minutes.';
    }

    return '';
  }, [form]);

  if (!form) {
    return (
      <main className="settings-shell">
        <header>
          <h1>PuasaNotch Settings</h1>
        </header>
        {error ? <div className="message error">{error}</div> : <p>Loading settings...</p>}
        <div className="actions" style={{ marginTop: 12 }}>
          <button type="button" onClick={() => window.location.reload()}>
            Retry
          </button>
        </div>
      </main>
    );
  }

  const updateField = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((prev) => {
      if (!prev) {
        return prev;
      }
      return {
        ...prev,
        [key]: value,
      };
    });
  };

  const applyResolvedCoordinates = (latitude: number, longitude: number, timezone: string) => {
    updateField('latitude', formatCoordinate(latitude));
    updateField('longitude', formatCoordinate(longitude));
    updateField('timezone', timezone);
  };

  /**
   * Save only the overlay fields, straight to the store, without
   * geocoding the city or touching any other setting. This is what makes
   * position adjustment easy: every nudge/stepper tap moves the overlay
   * immediately and persists, even if the selected city cannot be
   * geocoded. Location fields already typed in the form are left alone.
   */
  const applyOverlayPatch = async (
    nextForm: FormState,
    note = 'Posisi overlay diperbarui dan tersimpan.',
  ) => {
    setPositionBusy(true);
    setError('');
    setStatus('');

    try {
      const updated = await window.puasaNotch.updateSettings({
        overlay: {
          enabled: nextForm.overlayEnabled,
          followMouseDisplay: nextForm.followMouseDisplay,
          yOffset: parseNumericInput(nextForm.yOffset),
          position: nextForm.overlayPosition,
          notchWidthPx: parseNumericInput(nextForm.notchWidthPx),
          notchGapPx: parseNumericInput(nextForm.notchGapPx),
          xOffsetPx: parseNumericInput(nextForm.xOffsetPx),
          splitSegmentWidthPx: parseNumericInput(nextForm.splitSegmentWidthPx),
          use24Hour: nextForm.use24Hour,
          autoHideOutsideRamadan: nextForm.autoHideOutsideRamadan,
        },
      });

      setForm((prev) => {
        if (!prev) {
          return prev;
        }

        return {
          ...prev,
          overlayEnabled: updated.overlay.enabled,
          followMouseDisplay: updated.overlay.followMouseDisplay,
          yOffset: String(updated.overlay.yOffset),
          overlayPosition: updated.overlay.position ?? 'right',
          notchWidthPx: String(updated.overlay.notchWidthPx ?? 220),
          notchGapPx: String(updated.overlay.notchGapPx ?? 8),
          xOffsetPx: String(updated.overlay.xOffsetPx ?? 0),
          splitSegmentWidthPx: String(updated.overlay.splitSegmentWidthPx ?? 210),
          use24Hour: updated.overlay.use24Hour,
          autoHideOutsideRamadan: updated.overlay.autoHideOutsideRamadan,
        };
      });
      setStatus(note);
    } catch (caughtError: unknown) {
      const message =
        caughtError instanceof Error ? caughtError.message : 'Gagal menerapkan posisi overlay';
      setError(message);
    } finally {
      setPositionBusy(false);
    }
  };

  const nudgeOverlay = (dx: number, dy: number) => {
    if (!form || positionBusy) {
      return;
    }

    const nextForm: FormState = {
      ...form,
      xOffsetPx: String(parseNumericInput(form.xOffsetPx) + dx),
      yOffset: String(parseNumericInput(form.yOffset) + dy),
    };
    setForm(nextForm);
    void applyOverlayPatch(nextForm);
  };

  const stepOverlayField = (
    field: 'notchWidthPx' | 'notchGapPx' | 'xOffsetPx' | 'yOffset' | 'splitSegmentWidthPx',
    delta: number,
  ) => {
    if (!form || positionBusy) {
      return;
    }

    const nextForm: FormState = {
      ...form,
      [field]: String(parseNumericInput(form[field]) + delta),
    };
    setForm(nextForm);
    void applyOverlayPatch(nextForm);
  };

  const resetOverlayPosition = () => {
    if (!form || positionBusy) {
      return;
    }

    const nextForm: FormState = {
      ...form,
      overlayPosition: 'right',
      yOffset: '0',
      notchWidthPx: '220',
      notchGapPx: '8',
      xOffsetPx: '0',
      splitSegmentWidthPx: '210',
    };
    setForm(nextForm);
    void applyOverlayPatch(nextForm, 'Posisi overlay direset ke samping notch kanan.');
  };

  const applyPositionFromForm = () => {
    if (!form || positionBusy) {
      return;
    }

    void applyOverlayPatch(form);
  };

  const changeOverlayPosition = (position: OverlayPosition) => {
    if (!form || positionBusy) {
      return;
    }

    const nextForm: FormState = { ...form, overlayPosition: position };
    setForm(nextForm);
    void applyOverlayPatch(nextForm);
  };

  const loadCitiesForCountry = async (country: CountryOption): Promise<void> => {
    setStatus('');
    setError('');
    setLocationBusy(true);

    try {
      const cityOptions = normalizeCityList(await window.puasaNotch.listCities(country.name));
      setCities(cityOptions);

      const firstCity = cityOptions[0];
      if (!firstCity) {
        updateField('city', '');
        setError(`Daftar kota untuk ${country.name} kosong.`);
        return;
      }

      updateField('city', firstCity);
      const resolved = await window.puasaNotch.geocodeCity(firstCity, country.code);
      applyResolvedCoordinates(resolved.latitude, resolved.longitude, resolved.timezone);
      setStatus(`Negara ${country.name} dipilih. Kota default: ${firstCity}.`);
    } catch (caughtError: unknown) {
      const message =
        caughtError instanceof Error
          ? caughtError.message
          : `Failed to load cities for ${country.name}`;
      setError(message);
      const fallbackCities = form.city ? [form.city] : [];
      setCities(fallbackCities);
      if (fallbackCities.length === 0) {
        updateField('city', '');
      }
    } finally {
      setLocationBusy(false);
    }
  };

  const onCountryChanged = async (countryCode: string) => {
    const nextCountry = countries.find((entry) => entry.code === countryCode);
    if (!nextCountry) {
      return;
    }

    updateField('countryCode', nextCountry.code);
    updateField('countryName', nextCountry.name);
    updateField('city', '');
    setCities([]);

    await loadCitiesForCountry(nextCountry);
  };

  const onCityChanged = async (city: string) => {
    updateField('city', city);

    if (!city || !form.countryCode) {
      return;
    }

    setStatus('');
    setError('');
    setLocationBusy(true);

    try {
      const resolved = await window.puasaNotch.geocodeCity(city, form.countryCode);
      applyResolvedCoordinates(resolved.latitude, resolved.longitude, resolved.timezone);
      setStatus(`Lokasi ${city} diperbarui otomatis.`);
    } catch (caughtError: unknown) {
      const message =
        caughtError instanceof Error ? caughtError.message : 'Failed to resolve city coordinates';
      setError(message);
    } finally {
      setLocationBusy(false);
    }
  };

  const onSave = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setStatus('');
    setError('');

    if (validationError) {
      setError(validationError);
      return;
    }

    setLocationBusy(true);

    try {
      // Only re-geocode when the location actually changed. If the city
      // cannot be resolved (e.g. "Kota Bengkulu"), keep the coordinates
      // already in the form and still save everything else — a location
      // lookup failure must not discard a position change or any other
      // setting the user just made.
      const locationChanged =
        !loadedLocation ||
        loadedLocation.city !== form.city.trim() ||
        loadedLocation.countryCode !== form.countryCode;
      let nextForm: FormState = form;
      let geocodeWarning = '';

      if (locationChanged) {
        try {
          const resolved = await window.puasaNotch.geocodeCity(form.city.trim(), form.countryCode);
          nextForm = {
            ...form,
            latitude: formatCoordinate(resolved.latitude),
            longitude: formatCoordinate(resolved.longitude),
            timezone: resolved.timezone,
          };
        } catch {
          geocodeWarning = ' Kota tidak ditemukan oleh geocoder, koordinat lama dipertahankan.';
        }
      }

      const updated = await window.puasaNotch.updateSettings(toPatch(nextForm));
      setLoadedLocation({ city: nextForm.city.trim(), countryCode: nextForm.countryCode });
      setForm({
        ...toFormState(updated, {
          name: form.countryName,
          code: form.countryCode,
        }),
        city: nextForm.city,
      });
      const updatedLog = await window.puasaNotch.getNotificationLog();
      setLogs(updatedLog);
      const refreshed = await window.puasaNotch.refreshSchedule();
      const syncInfo = refreshed.scheduleSyncStatus.lastError
        ? ` (${refreshed.scheduleSyncStatus.lastError})`
        : '';
      setStatus(`Settings saved. ${sourceLabel(refreshed)}${syncInfo}${geocodeWarning}`);
    } catch (caughtError: unknown) {
      const message =
        caughtError instanceof Error ? caughtError.message : 'Failed to save settings';
      setError(message);
    } finally {
      setLocationBusy(false);
    }
  };

  const onRefresh = async () => {
    setStatus('');
    setError('');

    try {
      const refreshed = await window.puasaNotch.refreshSchedule();
      const updatedLog = await window.puasaNotch.getNotificationLog();
      setLogs(updatedLog);
      const syncInfo = refreshed.scheduleSyncStatus.lastError
        ? ` (${refreshed.scheduleSyncStatus.lastError})`
        : '';
      setStatus(`${sourceLabel(refreshed)}${syncInfo}`);
    } catch (caughtError: unknown) {
      const message =
        caughtError instanceof Error ? caughtError.message : 'Failed to refresh schedule';
      setError(message);
    }
  };

  return (
    <main className="settings-shell">
      <header>
        <h1>PuasaNotch Settings</h1>
        <p>Pilih negara dan kota dari dropdown. Latitude, longitude, timezone diisi otomatis.</p>
      </header>

      <div className="message-stack">
        {validationError ? <div className="message error">{validationError}</div> : null}
        {error ? <div className="message error">{error}</div> : null}
        {status ? <div className="message success">{status}</div> : null}
      </div>

      <form onSubmit={onSave} className="settings-form">
        <section>
          <h2>Posisi Overlay</h2>
          <p className="position-readout">
            Geser: X {parseNumericInput(form.xOffsetPx) || 0} px, Y{' '}
            {parseNumericInput(form.yOffset) || 0} px
            {' · '}Notch: {parseNumericInput(form.notchWidthPx) || 0} px, gap{' '}
            {parseNumericInput(form.notchGapPx) || 0} px
          </p>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={form.overlayEnabled}
              onChange={(event) => updateField('overlayEnabled', event.target.checked)}
            />
            Enable overlay
          </label>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={form.followMouseDisplay}
              onChange={(event) => updateField('followMouseDisplay', event.target.checked)}
            />
            Follow mouse display
          </label>
          <label>
            Overlay position
            <select
              value={form.overlayPosition}
              onChange={(event) => changeOverlayPosition(event.target.value as OverlayPosition)}
              disabled={positionBusy}
            >
              {OVERLAY_POSITIONS.map((position) => (
                <option key={position} value={position}>
                  {POSITION_LABELS[position]}
                </option>
              ))}
            </select>
          </label>
          <small>
            Side positions sit flush beside the notch, level with it, so the centre of the screen —
            a browser address bar and tabs — stays visible. Center puts the overlay back below the
            notch. Split opens two windows, one on each side of the notch: the left shows the city
            and event, the right shows the countdown; clicking either opens the schedule panel.
            Changing the position applies immediately.
          </small>
          <div className="nudge-pad" aria-label="Geser overlay">
            <button type="button" disabled={positionBusy} onClick={() => nudgeOverlay(0, -4)}>
              ↑
            </button>
            <button type="button" disabled={positionBusy} onClick={() => nudgeOverlay(-4, 0)}>
              ←
            </button>
            <button type="button" disabled={positionBusy} onClick={() => nudgeOverlay(0, 4)}>
              ↓
            </button>
            <button type="button" disabled={positionBusy} onClick={() => nudgeOverlay(4, 0)}>
              →
            </button>
          </div>
          <small>
            Tombol panah menggeser overlay 4 px per klik dan langsung tersimpan — lihat overlay di
            atas layar sambil menekan. Untuk lompatan lebih besar, tekan berulang kali atau ubah
            angka di bawah lalu tekan Terapkan posisi.
          </small>
          <div className="stepper-row">
            <span>Estimated notch width (px)</span>
            <button
              type="button"
              disabled={positionBusy}
              onClick={() => stepOverlayField('notchWidthPx', -20)}
            >
              −
            </button>
            <input
              type="number"
              value={form.notchWidthPx}
              onChange={(event) => updateField('notchWidthPx', event.target.value)}
            />
            <button
              type="button"
              disabled={positionBusy}
              onClick={() => stepOverlayField('notchWidthPx', 20)}
            >
              +
            </button>
          </div>
          <div className="stepper-row">
            <span>Gap from notch (px)</span>
            <button
              type="button"
              disabled={positionBusy}
              onClick={() => stepOverlayField('notchGapPx', -8)}
            >
              −
            </button>
            <input
              type="number"
              value={form.notchGapPx}
              onChange={(event) => updateField('notchGapPx', event.target.value)}
            />
            <button
              type="button"
              disabled={positionBusy}
              onClick={() => stepOverlayField('notchGapPx', 8)}
            >
              +
            </button>
          </div>
          <div className="stepper-row">
            <span>Lebar tiap segmen, mode split (px)</span>
            <button
              type="button"
              disabled={positionBusy}
              onClick={() => stepOverlayField('splitSegmentWidthPx', -10)}
            >
              −
            </button>
            <input
              type="number"
              value={form.splitSegmentWidthPx}
              onChange={(event) => updateField('splitSegmentWidthPx', event.target.value)}
            />
            <button
              type="button"
              disabled={positionBusy}
              onClick={() => stepOverlayField('splitSegmentWidthPx', 10)}
            >
              +
            </button>
          </div>
          <small>
            Electron cannot read the real notch size, so this is an estimate (default 220 px).
            Increase the width or decrease the gap if the pill floats away from the notch; do the
            opposite if it overlaps the notch. Tombol +/− langsung tersimpan.
          </small>
          <div className="stepper-row">
            <span>Geser horizontal X (px)</span>
            <button
              type="button"
              disabled={positionBusy}
              onClick={() => stepOverlayField('xOffsetPx', -4)}
            >
              −
            </button>
            <input
              type="number"
              value={form.xOffsetPx}
              onChange={(event) => updateField('xOffsetPx', event.target.value)}
            />
            <button
              type="button"
              disabled={positionBusy}
              onClick={() => stepOverlayField('xOffsetPx', 4)}
            >
              +
            </button>
          </div>
          <div className="stepper-row">
            <span>Geser vertikal Y (px)</span>
            <button
              type="button"
              disabled={positionBusy}
              onClick={() => stepOverlayField('yOffset', -4)}
            >
              −
            </button>
            <input
              type="number"
              value={form.yOffset}
              onChange={(event) => updateField('yOffset', event.target.value)}
            />
            <button
              type="button"
              disabled={positionBusy}
              onClick={() => stepOverlayField('yOffset', 4)}
            >
              +
            </button>
          </div>
          <small>
            Positif X menggeser ke kanan, positif Y menggeser ke bawah. Angka yang diketik langsung
            diterapkan dengan tombol di bawah, tanpa perlu Save Settings dan tanpa geocoding kota.
          </small>
          <div className="actions">
            <button type="button" disabled={positionBusy} onClick={applyPositionFromForm}>
              {positionBusy ? 'Menerapkan...' : 'Terapkan posisi'}
            </button>
            <button type="button" disabled={positionBusy} onClick={resetOverlayPosition}>
              Reset posisi
            </button>
          </div>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={form.use24Hour}
              onChange={(event) => updateField('use24Hour', event.target.checked)}
            />
            Use 24-hour clock
          </label>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={form.autoHideOutsideRamadan}
              onChange={(event) => updateField('autoHideOutsideRamadan', event.target.checked)}
            />
            Auto-hide outside Ramadan (optional)
          </label>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={form.showHijriDate}
              onChange={(event) => updateField('showHijriDate', event.target.checked)}
            />
            Show Hijri date on expanded panel
          </label>
        </section>

        <section>
          <h2>Location</h2>
          <label>
            Negara
            <select
              value={form.countryCode}
              onChange={(event) => {
                void onCountryChanged(event.target.value);
              }}
              disabled={locationBusy || countries.length === 0}
              required
            >
              <option value="">Pilih negara</option>
              {countries.map((country) => (
                <option key={country.code} value={country.code}>
                  {country.name}
                </option>
              ))}
            </select>
          </label>

          <label>
            Kota
            <select
              value={form.city}
              onChange={(event) => {
                void onCityChanged(event.target.value);
              }}
              disabled={locationBusy || cities.length === 0 || !form.countryCode}
              required
            >
              <option value="">Pilih kota</option>
              {cities.map((city) => (
                <option key={city} value={city}>
                  {city}
                </option>
              ))}
            </select>
          </label>

          <label>
            Latitude
            <input type="number" step="0.0001" value={form.latitude} readOnly />
          </label>
          <label>
            Longitude
            <input type="number" step="0.0001" value={form.longitude} readOnly />
          </label>
          <label>
            Timezone
            <input value={form.timezone} readOnly />
          </label>
          <small>
            Prayer-time calculation tetap offline. Internet hanya dipakai untuk list negara/kota dan
            resolve koordinat.
          </small>
        </section>

        <section>
          <h2>Prayer Calculation</h2>
          <label>
            Method
            <select
              value={form.calculationMethod}
              onChange={(event) =>
                updateField('calculationMethod', event.target.value as PrayerMethod)
              }
            >
              {METHODS.map((method) => (
                <option key={method} value={method}>
                  {METHOD_LABELS[method]}
                </option>
              ))}
            </select>
          </label>
          <small>
            Untuk Indonesia disarankan gunakan <strong>Kemenag (Indonesia / SIHAT)</strong>.
          </small>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={form.scheduleSyncEnabled}
              onChange={(event) => updateField('scheduleSyncEnabled', event.target.checked)}
            />
            Sinkron jadwal Kemenag online (opsional)
          </label>
          <small>
            Saat aktif, app akan ambil jadwal per kota dari sumber Kemenag-compatible. Kalau gagal,
            otomatis fallback ke hitung offline lokal.
          </small>
          <label>
            Imsak offset (minutes before Fajr)
            <input
              type="number"
              min={0}
              max={90}
              value={form.imsakOffsetMinutes}
              onChange={(event) => updateField('imsakOffsetMinutes', event.target.value)}
            />
          </label>
          <label>
            Fasting start event
            <select
              value={form.fastingStartEvent}
              onChange={(event) =>
                updateField('fastingStartEvent', event.target.value as 'imsak' | 'fajr')
              }
            >
              <option value="imsak">Imsak</option>
              <option value="fajr">Subuh</option>
            </select>
          </label>
        </section>

        <section>
          <h2>Reminder Offsets (wajib, minutes, comma-separated)</h2>
          <label>
            Subuh offsets
            <input
              value={form.remindersFajr}
              onChange={(event) => updateField('remindersFajr', event.target.value)}
            />
          </label>
          <label>
            Zuhur offsets
            <input
              value={form.remindersDhuhr}
              onChange={(event) => updateField('remindersDhuhr', event.target.value)}
            />
          </label>
          <label>
            Asar offsets
            <input
              value={form.remindersAsr}
              onChange={(event) => updateField('remindersAsr', event.target.value)}
            />
          </label>
          <label>
            Maghrib offsets
            <input
              value={form.remindersMaghrib}
              onChange={(event) => updateField('remindersMaghrib', event.target.value)}
            />
          </label>
          <label>
            Isya offsets
            <input
              value={form.remindersIsha}
              onChange={(event) => updateField('remindersIsha', event.target.value)}
            />
          </label>
          <small>
            Default wajib reminders are -15, -10, -5, 0. Non-wajib events (Imsak/Syuruq/Dhuha)
            remain available in backend but are not exposed here.
          </small>
        </section>

        <div className="actions">
          <button type="submit" disabled={locationBusy}>
            {locationBusy ? 'Saving...' : 'Save Settings'}
          </button>
          <button type="button" onClick={onRefresh}>
            Refresh Schedule
          </button>
        </div>
      </form>

      <section className="log-section">
        <h2>Recent Notifications</h2>
        {logs.length === 0 ? (
          <p>No notifications fired in this session.</p>
        ) : (
          <ul>
            {logs.slice(0, 12).map((entry) => (
              <li key={entry.id}>
                <strong>{entry.event}</strong> ({entry.reminderOffsetMinutes}m) fired at{' '}
                {new Date(entry.firedAt).toLocaleString()}
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
