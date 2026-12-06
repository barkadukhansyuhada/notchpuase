import { BrowserWindow, screen, type WebContents } from 'electron';
import path from 'node:path';
import type {
  OverlayDisplayMetrics,
  OverlaySettings,
  OverlayState,
  OverlayWindowSide,
} from '../../shared/types';
import {
  EXPANDED_FALLBACK_HEIGHT,
  NOTCH_MENU_BAR_THRESHOLD_PX,
  normalizeExpandedMeasuredHeight,
  resolveOverlayBounds,
  shouldApplyExpandedMeasuredHeight,
} from './overlaySizing';

const COLLAPSED_SIZE = { width: 320, height: 59 };
const COLLAPSED_PROMPT_SIZE = { width: 398, height: 98 };
const EXPANDED_SIZE = { width: 320, height: EXPANDED_FALLBACK_HEIGHT };
const DEFAULT_SPLIT_SEGMENT_WIDTH_PX = 210;
const OVERLAY_ANIMATION_DURATION_MS = 220;
const OVERLAY_ANIMATION_INTERVAL_MS = 1000 / 60;

interface WindowManagerOptions {
  preloadPath: string;
  overlayUrl: string;
  settingsUrl: string;
  initialOverlaySettings: OverlaySettings;
}

export class WindowManager {
  private readonly preloadPath: string;
  private readonly overlayUrl: string;
  private readonly settingsUrl: string;
  private overlaySettings: OverlaySettings;

  /**
   * One entry per overlay window. Single positions (`center`/`right`/`left`)
   * keep one entry; `split` keeps two — one flush beside each side of the
   * notch — while the app stays a single process with one shared state.
   */
  private overlayWindows = new Map<OverlayWindowSide, BrowserWindow>();
  private settingsWindow: BrowserWindow | null = null;
  private overlayState: OverlayState = 'hidden';
  private splitExpandedSide: OverlayWindowSide | null = null;

  private stateListeners = new Set<(state: OverlayState) => void>();
  private followMouseInterval: NodeJS.Timeout | null = null;
  private boundsAnimationInterval: NodeJS.Timeout | null = null;
  private isBoundsAnimating = false;
  private expandedMeasuredHeight: number | null = null;
  private currentDisplayId: number | null = null;
  private reminderPromptActive = false;

  constructor(options: WindowManagerOptions) {
    this.preloadPath = options.preloadPath;
    this.overlayUrl = options.overlayUrl;
    this.settingsUrl = options.settingsUrl;
    this.overlaySettings = options.initialOverlaySettings;

    screen.on('display-added', () => this.repositionOverlay());
    screen.on('display-removed', () => this.repositionOverlay());
    screen.on('display-metrics-changed', () => this.repositionOverlay());
  }

  private isSplitMode(): boolean {
    return this.overlaySettings.position === 'split';
  }

  private desiredSides(): OverlayWindowSide[] {
    if (this.isSplitMode()) {
      return ['left', 'right'];
    }
    return [this.overlaySettings.position === 'left' ? 'left' : 'right'];
  }

  private primaryWindow(): BrowserWindow | null {
    return this.overlayWindows.get('right') ?? this.overlayWindows.get('left') ?? null;
  }

  private ensureOverlayWindows(): void {
    const desired = new Set(this.desiredSides());
    for (const [side, window] of [...this.overlayWindows.entries()]) {
      if (!desired.has(side)) {
        window.destroy();
        this.overlayWindows.delete(side);
      }
    }
    for (const side of desired) {
      if (!this.overlayWindows.has(side)) {
        this.createOverlayWindowForSide(side);
      }
    }
  }

  public createOverlayWindow(): BrowserWindow {
    this.ensureOverlayWindows();
    const primary = this.primaryWindow();
    if (!primary) {
      throw new Error('Failed to create overlay window');
    }
    return primary;
  }

  private createOverlayWindowForSide(side: OverlayWindowSide): BrowserWindow {
    const size = this.getSizeForState('collapsed');
    const window = new BrowserWindow({
      width: size.width,
      height: size.height,
      frame: false,
      transparent: true,
      resizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      show: false,
      hasShadow: false,
      alwaysOnTop: true,
      focusable: true,
      movable: false,
      roundedCorners: false,
      backgroundColor: '#00000000',
      webPreferences: {
        preload: this.preloadPath,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        backgroundThrottling: false,
      },
    });

    window.setAlwaysOnTop(true, 'screen-saver', 1);
    window.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    window.setFullScreenable(false);
    window.setHasShadow(false);
    window.setWindowButtonVisibility(false);
    window.setHiddenInMissionControl(true);
    window.setContentProtection(true);

    window.on('blur', () => {
      if (this.overlayState === 'expanded') {
        this.setOverlayState('collapsed');
      }
    });

    window.on('closed', () => {
      this.stopBoundsAnimation();
      this.overlayWindows.delete(side);
    });

    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

    this.loadIntoWindow(window, this.overlayUrl, side);
    this.overlayWindows.set(side, window);
    this.updateFollowMouseLoop();

    return window;
  }

  public createSettingsWindow(): BrowserWindow {
    if (this.settingsWindow) {
      return this.settingsWindow;
    }

    this.settingsWindow = new BrowserWindow({
      width: 500,
      height: 720,
      show: false,
      resizable: false,
      title: 'PuasaNotch Settings',
      webPreferences: {
        preload: this.preloadPath,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });

    this.settingsWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    this.settingsWindow.on('close', (event) => {
      event.preventDefault();
      this.settingsWindow?.hide();
    });
    this.settingsWindow.on('closed', () => {
      this.settingsWindow = null;
    });

    this.loadIntoWindow(this.settingsWindow, this.settingsUrl);
    return this.settingsWindow;
  }

  public openSettingsWindow(): void {
    const window = this.createSettingsWindow();
    window.show();
    window.focus();
  }

  public getOverlayState(): OverlayState {
    return this.overlayState;
  }

  public getSplitExpandedSide(): OverlayWindowSide | null {
    return this.isSplitMode() ? this.splitExpandedSide : null;
  }

  /** Map an IPC sender back to the overlay window side it came from. */
  public sideForWebContents(webContents: WebContents): OverlayWindowSide | null {
    for (const [side, window] of this.overlayWindows.entries()) {
      if (window.webContents === webContents) {
        return side;
      }
    }
    return null;
  }

  public hasOverlayWindow(): boolean {
    return this.overlayWindows.size > 0;
  }

  public getOverlayDisplayMetrics(): OverlayDisplayMetrics {
    const display = this.chooseDisplay();
    this.currentDisplayId = display.id;

    const menuBarHeightPx = Math.max(0, display.workArea.y - display.bounds.y);
    const isLikelyNotched = menuBarHeightPx >= NOTCH_MENU_BAR_THRESHOLD_PX;

    return {
      displayId: display.id,
      menuBarHeightPx: Math.round(menuBarHeightPx),
      safeTopInsetPx: Math.round(isLikelyNotched ? menuBarHeightPx : 0),
      isLikelyNotched,
    };
  }

  public setOverlaySettings(settings: OverlaySettings): void {
    const wasSplit = this.isSplitMode();
    this.overlaySettings = settings;
    this.ensureOverlayWindows();
    this.updateFollowMouseLoop();

    // A mode change can leave a stale expanded side behind; reset it when
    // leaving split mode so a later return to split starts collapsed.
    if (wasSplit && !this.isSplitMode()) {
      this.splitExpandedSide = null;
    }

    if (this.overlayState !== 'hidden') {
      // Switching into split mode creates a second window that starts
      // hidden; show it (without stealing focus) so both segments appear.
      for (const [side, window] of this.overlayWindows.entries()) {
        if (
          this.isSplitMode() &&
          this.overlayState === 'expanded' &&
          side !== this.splitExpandedSide
        ) {
          continue;
        }
        if (!window.isVisible()) {
          window.showInactive();
        }
      }
      this.repositionOverlay();
    }
  }

  public onOverlayStateChanged(listener: (state: OverlayState) => void): () => void {
    this.stateListeners.add(listener);
    return () => {
      this.stateListeners.delete(listener);
    };
  }

  public toggleOverlayVisibility(): void {
    if (this.overlayState === 'hidden') {
      this.setOverlayState('collapsed');
      return;
    }

    this.setOverlayState('hidden');
  }

  public toggleOverlayExpanded(side?: OverlayWindowSide | null): void {
    if (this.overlayState === 'hidden') {
      this.setOverlayState('collapsed');
      return;
    }

    this.setOverlayState(
      this.overlayState === 'expanded' ? 'collapsed' : 'expanded',
      side ?? undefined,
    );
  }

  public collapseOverlay(): void {
    if (this.overlayState === 'expanded') {
      this.setOverlayState('collapsed');
    }
  }

  public setExpandedMeasuredHeight(height: number, side?: OverlayWindowSide | null): void {
    const nextHeight = normalizeExpandedMeasuredHeight(height);
    if (!shouldApplyExpandedMeasuredHeight(this.expandedMeasuredHeight, nextHeight)) {
      return;
    }

    this.expandedMeasuredHeight = nextHeight;

    // In split mode only the expanded window reports a panel height; ignore
    // reports from the hidden sibling window.
    if (this.isSplitMode() && side && side !== this.splitExpandedSide) {
      return;
    }

    const target =
      this.isSplitMode() && this.splitExpandedSide
        ? this.overlayWindows.get(this.splitExpandedSide)
        : this.primaryWindow();
    if (!target || this.overlayState !== 'expanded' || this.isBoundsAnimating) {
      return;
    }

    target.setBounds(
      this.getTargetBoundsForState(
        'expanded',
        undefined,
        this.splitExpandedSide ?? side ?? undefined,
      ),
      false,
    );
    target.setAlwaysOnTop(true, 'screen-saver', 1);
  }

  public setReminderPromptActive(active: boolean): void {
    if (this.reminderPromptActive === active) {
      return;
    }

    this.reminderPromptActive = active;
    if (
      this.overlayWindows.size === 0 ||
      this.overlayState !== 'collapsed' ||
      this.isBoundsAnimating
    ) {
      return;
    }

    for (const [side, window] of this.overlayWindows.entries()) {
      window.setBounds(this.getTargetBoundsForState('collapsed', undefined, side), false);
      window.setAlwaysOnTop(true, 'screen-saver', 1);
    }
  }

  public setOverlayState(nextState: OverlayState, side?: OverlayWindowSide | null): void {
    this.ensureOverlayWindows();
    if (this.overlayWindows.size === 0) {
      return;
    }

    const previousState = this.overlayState;
    this.overlayState = nextState;

    if (nextState === 'hidden') {
      this.splitExpandedSide = null;
      this.stopBoundsAnimation();
      for (const window of this.overlayWindows.values()) {
        window.hide();
      }
      this.emitState();
      this.updateFollowMouseLoop();
      return;
    }

    if (this.isSplitMode()) {
      this.setSplitOverlayState(nextState, previousState, side ?? undefined);
      this.emitState();
      this.updateFollowMouseLoop();
      return;
    }

    this.splitExpandedSide = null;
    const window = this.primaryWindow();
    if (!window) {
      return;
    }

    const targetBounds = this.getTargetBoundsForState(nextState);

    if (!window.isVisible()) {
      window.showInactive();
    }

    const shouldAnimateBounds =
      (previousState === 'collapsed' && nextState === 'expanded') ||
      (previousState === 'expanded' && nextState === 'collapsed');

    if (shouldAnimateBounds) {
      this.animateOverlayBoundsTo(window, targetBounds, () => {
        if (nextState === 'expanded') {
          window.setBounds(this.getTargetBoundsForState('expanded'), false);
        }
        if (nextState === 'expanded') {
          window.focus();
        }
      });
    } else {
      this.stopBoundsAnimation();
      window.setBounds(targetBounds, false);
      if (nextState === 'expanded') {
        window.focus();
      }
    }

    this.emitState();
    this.updateFollowMouseLoop();
  }

  private setSplitOverlayState(
    nextState: OverlayState,
    previousState: OverlayState,
    side: OverlayWindowSide | undefined,
  ): void {
    if (nextState === 'collapsed') {
      this.splitExpandedSide = null;
      for (const [entrySide, window] of this.overlayWindows.entries()) {
        if (!window.isVisible()) {
          window.showInactive();
        }
        window.setBounds(this.getTargetBoundsForState('collapsed', undefined, entrySide), false);
        window.setAlwaysOnTop(true, 'screen-saver', 1);
      }
      return;
    }

    // Expanded in split mode: exactly one window grows into the panel, on
    // the side the user clicked; the sibling window hides.
    const expandedSide = side ?? this.splitExpandedSide ?? 'right';
    this.splitExpandedSide = expandedSide;

    for (const [entrySide, window] of this.overlayWindows.entries()) {
      if (entrySide !== expandedSide) {
        window.hide();
      }
    }

    const window = this.overlayWindows.get(expandedSide);
    if (!window) {
      return;
    }

    const targetBounds = this.getTargetBoundsForState('expanded', undefined, expandedSide);
    if (!window.isVisible()) {
      window.showInactive();
    }

    if (previousState === 'collapsed') {
      this.animateOverlayBoundsTo(window, targetBounds, () => {
        window.setBounds(this.getTargetBoundsForState('expanded', undefined, expandedSide), false);
        window.focus();
      });
    } else {
      this.stopBoundsAnimation();
      window.setBounds(targetBounds, false);
      window.focus();
    }
  }

  public repositionOverlay(displayId?: number): void {
    if (
      this.overlayWindows.size === 0 ||
      this.overlayState === 'hidden' ||
      this.isBoundsAnimating
    ) {
      return;
    }

    for (const [side, window] of this.overlayWindows.entries()) {
      if (
        this.isSplitMode() &&
        this.overlayState === 'expanded' &&
        side !== this.splitExpandedSide
      ) {
        continue;
      }
      window.setBounds(this.getTargetBoundsForState(this.overlayState, displayId, side), false);
      window.setAlwaysOnTop(true, 'screen-saver', 1);
    }
  }

  public sendToOverlay(channel: string, payload: unknown): void {
    for (const window of this.overlayWindows.values()) {
      if (!window.isDestroyed()) {
        window.webContents.send(channel, payload);
      }
    }
  }

  public destroy(): void {
    this.stopBoundsAnimation();

    for (const window of this.overlayWindows.values()) {
      window.destroy();
    }
    this.overlayWindows.clear();
    this.settingsWindow?.destroy();
  }

  private chooseDisplay(displayId?: number) {
    if (displayId !== undefined) {
      const explicit = screen.getAllDisplays().find((display) => display.id === displayId);
      if (explicit) {
        return explicit;
      }
    }

    if (this.overlaySettings.followMouseDisplay || this.currentDisplayId === null) {
      return screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    }

    const remembered = screen
      .getAllDisplays()
      .find((display) => display.id === this.currentDisplayId);
    return remembered ?? screen.getPrimaryDisplay();
  }

  private updateFollowMouseLoop(): void {
    const shouldTrackMouse =
      this.overlaySettings.followMouseDisplay && this.overlayState !== 'hidden';

    if (!shouldTrackMouse) {
      if (this.followMouseInterval) {
        clearInterval(this.followMouseInterval);
        this.followMouseInterval = null;
      }
      return;
    }

    if (this.followMouseInterval) {
      return;
    }

    this.followMouseInterval = setInterval(() => {
      this.repositionOverlay();
    }, 750);
  }

  private getSizeForState(state: OverlayState): { width: number; height: number } {
    if (this.isSplitMode()) {
      const segmentWidth =
        this.overlaySettings.splitSegmentWidthPx ?? DEFAULT_SPLIT_SEGMENT_WIDTH_PX;
      if (state === 'collapsed' && this.reminderPromptActive) {
        return { width: segmentWidth, height: COLLAPSED_PROMPT_SIZE.height };
      }
      if (state === 'collapsed') {
        return { width: segmentWidth, height: COLLAPSED_SIZE.height };
      }
      // Expanded panel keeps the single-panel width, on the clicked side.
      return {
        width: EXPANDED_SIZE.width,
        height: this.expandedMeasuredHeight ?? EXPANDED_FALLBACK_HEIGHT,
      };
    }

    if (state === 'collapsed' && this.reminderPromptActive) {
      return COLLAPSED_PROMPT_SIZE;
    }

    if (state === 'expanded') {
      return {
        width: EXPANDED_SIZE.width,
        height: this.expandedMeasuredHeight ?? EXPANDED_FALLBACK_HEIGHT,
      };
    }

    return COLLAPSED_SIZE;
  }

  private getTargetBoundsForState(
    state: OverlayState,
    displayId?: number,
    side?: OverlayWindowSide,
  ) {
    const display = this.chooseDisplay(displayId);
    this.currentDisplayId = display.id;
    const size = this.getSizeForState(state);

    return resolveOverlayBounds({
      bounds: display.bounds,
      workArea: display.workArea,
      size,
      // In split mode each window is positioned by its own side; in single
      // mode by the stored position. Older stored settings predate
      // `position`; fall back to the side placement rather than the old
      // centred one.
      position: this.isSplitMode()
        ? (side ?? 'right')
        : ((this.overlaySettings.position ?? 'right') as 'center' | 'right' | 'left'),
      yOffset: this.overlaySettings.yOffset,
      notchWidthPx: this.overlaySettings.notchWidthPx,
      notchGapPx: this.overlaySettings.notchGapPx,
      xOffsetPx: this.overlaySettings.xOffsetPx,
    });
  }

  private animateOverlayBoundsTo(
    window: BrowserWindow,
    targetBounds: { x: number; y: number; width: number; height: number },
    onComplete: () => void,
  ): void {
    if (window.isDestroyed()) {
      onComplete();
      return;
    }

    const startBounds = window.getBounds();
    const steps = Math.max(
      1,
      Math.round(OVERLAY_ANIMATION_DURATION_MS / OVERLAY_ANIMATION_INTERVAL_MS),
    );
    let step = 0;

    this.stopBoundsAnimation();
    this.isBoundsAnimating = true;

    this.boundsAnimationInterval = setInterval(() => {
      if (window.isDestroyed()) {
        this.stopBoundsAnimation();
        onComplete();
        return;
      }

      step += 1;
      const t = Math.min(1, step / steps);
      const eased = 1 - Math.pow(1 - t, 3);

      const nextBounds = {
        x: Math.round(this.lerp(startBounds.x, targetBounds.x, eased)),
        y: Math.round(this.lerp(startBounds.y, targetBounds.y, eased)),
        width: Math.round(this.lerp(startBounds.width, targetBounds.width, eased)),
        height: Math.round(this.lerp(startBounds.height, targetBounds.height, eased)),
      };

      window.setBounds(nextBounds, false);

      if (t >= 1) {
        this.stopBoundsAnimation();
        window.setBounds(targetBounds, false);
        onComplete();
      }
    }, Math.round(OVERLAY_ANIMATION_INTERVAL_MS));
  }

  private stopBoundsAnimation(): void {
    if (this.boundsAnimationInterval) {
      clearInterval(this.boundsAnimationInterval);
      this.boundsAnimationInterval = null;
    }
    this.isBoundsAnimating = false;
  }

  private lerp(start: number, end: number, t: number): number {
    return start + (end - start) * t;
  }

  private loadIntoWindow(window: BrowserWindow, target: string, side?: OverlayWindowSide): void {
    if (target.startsWith('http://') || target.startsWith('https://')) {
      const separator = target.includes('?') ? '&' : '?';
      void window.loadURL(side ? `${target}${separator}side=${side}` : target);
      return;
    }

    if (side) {
      void window.loadFile(path.resolve(target), { query: { side } });
      return;
    }

    void window.loadFile(path.resolve(target));
  }

  private emitState(): void {
    for (const listener of this.stateListeners) {
      listener(this.overlayState);
    }
  }
}
