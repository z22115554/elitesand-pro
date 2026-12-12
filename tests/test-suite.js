'use strict';

// npm test 的完整順序：一步跑完才跑下一步，任何一步失敗就停下並回傳它的結束碼。
// 原本整串寫在 package.json 的 "test"，超過 Windows 命令列 8191 字的上限後，
// npm test 在 Windows（含 CI 的 windows-latest）一開始就「命令列太長」失敗。
// 新增測試檔：加在下面 STEPS 裡，不要再寫回 package.json。

const { spawnSync } = require('child_process');
const path = require('path');

const STEPS = [
  ['--test', 'tests/lyric-timeline-properties.test.js', 'tests/lrc-interlude-properties.test.js', 'tests/playlist-insertion-properties.test.js'],
  ['--test', 'tests/columnflow-glyph-state.test.js'],
  ['--test', 'tests/columnflow-word-spacing.test.js', 'tests/mirror-singing-highlight.test.js', 'tests/display-emergency-layer-visibility.test.js', 'tests/display-next-song-lyrics.test.js', 'tests/display-section-passive-sync.test.js', 'tests/facet-lyric-cache-ux.test.js', 'tests/local-upload-queue-confirmation.test.js', 'tests/media-storage-migration-wait.test.js', 'tests/playback-diagnostic.test.js', 'tests/playlist-single-row-remove.test.js', 'tests/twitch-reward-local-save-status.test.js', 'tests/youtube-cookie-retry-cancel.test.js', 'tests/youtube-duplicate-cancel.test.js', 'tests/danger-confirm-queue.test.js', 'tests/youtube-playlist-scan-draft.test.js', 'tests/youtube-risk-cancel.test.js'],
  ['--test', 'tests/update-pending-badge-order.test.js'],
  ['--test', 'tests/controller-lyrics-upload-status.test.js'],
  ['--test', 'tests/columnflow-word-spacing.test.js', 'tests/mirror-singing-highlight.test.js', 'tests/display-emergency-layer-visibility.test.js', 'tests/display-next-song-lyrics.test.js', 'tests/display-section-passive-sync.test.js', 'tests/facet-lyric-cache-ux.test.js', 'tests/local-upload-queue-confirmation.test.js', 'tests/media-storage-migration-wait.test.js', 'tests/playback-diagnostic.test.js', 'tests/playlist-single-row-remove.test.js', 'tests/twitch-reward-local-save-status.test.js', 'tests/youtube-cookie-retry-cancel.test.js', 'tests/youtube-duplicate-cancel.test.js', 'tests/youtube-playlist-scan-draft.test.js', 'tests/youtube-risk-cancel.test.js'],
  ['--test', 'tests/nekolive-panel-notices.test.js'],
  ['--test', 'tests/christmas-held.test.js'],
  ['--test', 'tests/playback-metadata-seek.test.js'],
  ['--test', 'tests/controller-progress-track.test.js'],
  ['--test', 'tests/lyrics-paste-response-owner.test.js'],

  ['--test', 'tests/player-playlist-add-view.test.js'],
  ['--test', 'tests/new-badges-reachable.test.js'],
  ['--test', 'tests/new-badges-reachable.test.js', 'tests/output-settings-search.test.js'],
  ['--test', 'tests/beat-analysis-pcm-buffer.test.js'],
  ['--test', 'tests/auto-sync-decode-buffer.test.js'],
  ['--test', 'tests/track-volume-debounce.test.js'],
  ['--test', 'tests/playlist-marquee-layout.test.js'],
  ['--test', 'tests/controller-lyrics-upload-target.test.js'],
  ['--test', 'tests/playlist-rename-row.test.js'],
  ['--test', 'tests/spectrum-analysis-responsiveness.test.js'],
  ['--test', 'tests/song-key-analysis.test.js', 'tests/song-key-format.test.js', 'tests/song-key-service.test.js', 'tests/song-key-consumers.test.js', 'tests/song-key-feedback.test.js', 'tests/song-key-shift.test.js', 'tests/song-key-shift-api.test.js'],
  ['--test', 'tests/player-mode-download-owner.test.js'],
  ['--test', 'tests/player-mode-account-open-owner.test.js'],
  ['--test', 'tests/player-mode-request-snapshot.test.js'],
  ['--test', 'tests/setlist-decor-frame.test.js'],
  ['--test', 'tests/setlist-minimal-ticker.test.js'],
  ['--test', 'tests/prompter-clock-jitter.test.js'],
  ['--test', 'tests/player-mode-library-count.test.js'],
  ['--test', 'tests/player-mode-library-metadata.test.js'],
  ['--test', 'tests/player-mode-status-index.test.js'],
  ['--test', 'tests/player-mode-preview-lyrics-update.test.js'],
  ['--test', 'tests/player-mode-shuffle-removal.test.js'],
  ['--test', 'tests/library-migration-player-mode-guard.test.js'],
  ['--test', 'tests/library-separation-error-controls.test.js'],
  ['--test', 'tests/window-capture-pending-preview.test.js'],
  ['--test', 'tests/player-mode-search-lifetime.test.js'],
  ['--test', 'tests/section-analysis-late-start-ack.test.js'],
  ['--test', 'tests/home-ai-collapsed-render.test.js'],
  ['--test', 'tests/hotkey-recording-cancel-focus.test.js'],
  ['--test', 'tests/twitch-runtime-status-order.test.js'],
  ['--test', 'tests/audio-setup-shared-waiters.test.js'],
  ['--test', 'tests/quick-template-button-reuse.test.js'],
  ['--test', 'tests/local-audio-overlapping-upload-ui.test.js'],
  ['--test', 'tests/lyric-file-drop-formats.test.js'],
  ['--test', 'tests/overlay-settings-field-patch.test.js'],
  ['--test', 'tests/settings-overview-row-order.test.js'],
  ['--test', 'tests/guide-checklist-accessible-status.test.js'],
  ['--test', 'tests/settings-search-mutations.test.js'],
  ['--test', 'tests/help-search.test.js'],
  ['--test', 'tests/missing-audio-batch-cancel-owner.test.js'],
  ['--test', 'tests/library-import-retry.test.js'],
  ['--test', 'tests/announcement-locale-refresh.test.js'],
  ['--test', 'tests/runtime-audit.test.js'],
  ['--test', 'tests/controller-lyrics-paste.test.js'],
  ['tests/run-tests.js'],
  ['--test', 'tests/state-recovery-write-failure.test.js'],
  ['tests/p0-installer-media-loss.test.js'],
  ['tests/pin-first-setup.test.js'],
  ['tests/device-access.test.js'],
  ['tests/webgpu-separation-upload.test.js'],
  ['tests/app-updater-v2.test.js'],
  ['--test', 'tests/app-updater-recovery.test.js'],
  ['--test', 'tests/issues-15-18-recovery.test.js'],
  ['--test', 'tests/port-occupancy-recovery.test.js'],
  ['tests/update-policy.test.js'],
  ['tests/update-provider.test.js'],
  ['--test', 'tests/cloudflare-update-provider.test.js'],
  ['--test', 'tests/update-policy-keygen.test.js'],
  ['--test', 'tests/update-runtime-fingerprint.test.js'],
  ['--test', 'tests/signed-update-artifact.test.js'],
  ['--test', 'tests/startup-incremental-update.test.js'],
  ['--test', 'tests/required-installer-handoff.test.js'],
  ['--test', 'tools/update-publisher/test/publish-hotfix.test.js', 'tools/update-publisher/test/r2-s3-store.test.js', 'tools/update-publisher/test/renew-plans.test.js', 'tools/update-publisher/test/renew-local.test.js'],
  ['tests/usage-telemetry.test.js'],
  ['tests/telemetry-daily.test.js'],
  ['--test', 'tests/usage-stats-v2.test.js', 'tests/ai-separation-speed-telemetry.test.js'],
  ['tests/lyric-offset-sync.test.js'],
  ['tests/onboarding-tour.test.js'],
  ['tests/updater-in-progress-lock.test.js'],
  ['--test', 'tests/safe-zip-extract.test.js'],
  ['--test', 'tests/startup-update-gate.test.js', 'tests/update-reminder.test.js'],
  ['--test', 'tests/startup-update-i18n.test.js'],
  ['--test', 'tests/installer-panel-locale.test.js'],
  ['--test', 'tests/manual-update-check.test.js'],
  ['tests/app-update-check.test.js'],
  ['--test', 'tests/font-reliability.test.js'],
  ['--test', 'tests/xieyin-v2-mapper.test.js'],
  ['--test', 'tests/japanese-g2p-provider.test.js'],
  ['--test', 'tests/romanizer-xieyin-v2-word-level.test.js'],
  ['--test', 'tests/song-request-relay.test.js'],
  ['--test', 'tests/twitch-redemption-recovery.test.js', 'tests/practice-diagnostics-report.test.js', 'tests/gpu-preference.test.js'],
  ['--test', 'tests/section-analysis-hardening.test.js'],
  ['--test', 'tests/moon-lanterns.test.js'],
  ['--test', 'tests/moon-event-cutoff.test.js'],
  ['--test', 'tests/hotkeys.test.js', 'tests/preview-layout.test.js', 'tests/setlist-layout-panel.test.js'],
  ['--test', 'tests/halloween-event.test.js'],
  ['--test', 'tests/halloween-interactions.test.js'],
  ['--test', 'tests/halloween-cauldron.test.js'],
  ['--test', 'tests/primary-model-download.test.js'],
  ['--test', 'tests/ai-install-background.test.js'],
  ['--test', 'tests/import-lyrics-pipeline.test.js'],
  ['--test', 'tests/webvtt-import.test.js'],
  ['--test', 'tests/word-lyrics-fallback.test.js', 'tests/lyrics-credit-roles.test.js', 'tests/lyrics-reclean.test.js', 'tests/krc-timed-spaces.test.js', 'tests/ttml-singer-codes.test.js', 'tests/lyrics-source-prefetch.test.js', 'tests/word-upgrade-timeout.test.js', 'tests/vocals-volume-independent.test.js', 'tests/precise-sync.test.js', 'tests/lyric-title-variants.test.js', 'tests/library-edit-meta.test.js', 'tests/song-notes.test.js', 'tests/prompter-line-note-edit.test.js'],
  ['--test', 'tests/youtube-search-latency.test.js', 'tests/youtube-progressive-search.test.js'],
  ['--test', 'tests/ytdlp-missing.test.js'],
  ['--test', 'tests/audio-component-setup.test.js', 'tests/ai-storage.test.js', 'tests/ai-storage-maintenance.test.js', 'tests/ai-storage-acl.test.js', 'tests/ai-storage-startup.test.js', 'tests/ai-storage-ipc.test.js', 'tests/ai-storage-panel.test.js', 'tests/ai-storage-uninstall.test.js', 'tests/ai-storage-uninstall-behaviour.test.js', 'tests/uninstall-purge.test.js'],
  ['--test', 'tests/security-dependencies.test.js'],
  ['--test', 'tests/i18n-coverage-audit.test.js'],
  ['--test', 'tests/donation-show.test.js', 'tests/nekolive-service.test.js', 'tests/dual-audio-output.test.js'],
  ['--test', 'tests/audit-51-all.test.js'],
  ['--test', 'tests/audio-m1-live-lock.test.js', 'tests/audio-m1-update.test.js', 'tests/audio-m1-output.test.js', 'tests/audio-m1-renderer-recovery.test.js'],
  ['--test', 'tests/custom-template.test.js', 'tests/custom-template-svg.test.js', 'tests/custom-template-webm.test.js', 'tests/custom-template-compat.test.js'],
  ['--test', 'tests/macos-support.test.js', 'tests/mac-beta-diagnostics.test.js', 'tests/mac-ai-separation.test.js', 'tests/mac-precise-sync.test.js'],
  ['--test', 'tests/align-model-status-polling.test.js'],
  ['--test', 'tests/lyric-phrases.test.js', 'tests/lyric-sections.test.js', 'tests/template-picker-previews.test.js'],
  ['--test', 'tests/template-preview-lifecycle.test.js'],
  ['--test', 'tests/missing-audio-recovery.test.js'],
  ['--test', 'tests/session-marker-read.test.js'],
  ['--test', 'tests/audit-51-twitch-pending-capacity.test.js', 'tests/bgm-lightweight-playlist.test.js', 'tests/bgm-refresh-stability.test.js', 'tests/controller-collection-overflow.test.js', 'tests/controller-collections-reconnect.test.js', 'tests/custom-template-import-outcomes.test.js', 'tests/ffmpeg-system-check-reasons.test.js', 'tests/font-picker-status.test.js', 'tests/font-scanner-retry.test.js', 'tests/home-lyric-countdown.test.js', 'tests/karaoke-style-frame-snapshot.test.js', 'tests/library-membership-refresh.test.js', 'tests/library-missing-cancel-focus.test.js', 'tests/library-practice-readiness.test.js', 'tests/library-refresh-response.test.js', 'tests/library-single-separation-start.test.js', 'tests/loudness-backfill-stale-file.test.js', 'tests/lyrics-reclean-locked-store.test.js', 'tests/lyrics-timeline-disconnected.test.js', 'tests/lyrics-upgrade-manual-race.test.js', 'tests/manual-xieyin-pending-romanization.test.js', 'tests/media-storage-migration-diagnostics.test.js', 'tests/missing-audio-timeout.test.js', 'tests/obs-launcher-clipboard.test.js', 'tests/obs-launcher-drag-status.test.js', 'tests/offset-send-feedback.test.js', 'tests/practice-guide-lookup-ux.test.js', 'tests/practice-input-error-ux.test.js', 'tests/practice-model-install-diagnostics.test.js', 'tests/practice-prep-import-ux.test.js', 'tests/setlist-get-once.test.js', 'tests/state-explicit-empty-progress.test.js', 'tests/youtube-import-cancel-ui.test.js', 'tests/youtube-next-cue-identity.test.js', 'tests/youtube-search-invalid-submission.test.js', 'tests/alert-obs-trial-status.test.js', 'tests/auto-sync-separation-reply.test.js', 'tests/diagnostic-export-status.test.js', 'tests/feedback-reviewed-snapshot.test.js', 'tests/ffmpeg-conversion-diagnostic.test.js', 'tests/ffmpeg-install-diagnostic.test.js', 'tests/home-lyric-marker-click-index.test.js', 'tests/home-lyric-marker-content.test.js', 'tests/home-lyric-marker-seek.test.js', 'tests/home-separation-start-status.test.js', 'tests/jizura-retired-side-measure.test.js', 'tests/local-audio-failure-diagnostics.test.js', 'tests/local-audio-upload-limits.test.js', 'tests/missing-audio-source-lookup.test.js', 'tests/practice-separation-start-ux.test.js', 'tests/public-request-approve-feedback.test.js', 'tests/public-request-postcard-ui.test.js', 'tests/session-refresh-confirmation.test.js', 'tests/webgpu-model-error.test.js', 'tests/ytdlp-import-diagnostics.test.js', 'tests/ytdlp-missing.test.js', 'tests/separation-timing.test.js', 'tests/youtube-unreachable.test.js', 'tests/player-mode.test.js', 'tests/player-mode-panel.test.js', 'tests/player-mode-requests.test.js', 'tests/player-mode-account.test.js', 'tests/player-mode-covers.test.js', 'tests/player-playlist-covers.test.js', 'tests/account-retry-live.test.js', 'tests/player-mode-recommendations.test.js', 'tests/player-instant-play.test.js', 'tests/youtube-account-store.test.js', 'tests/youtube-account-playlists.test.js', 'tests/youtube-account-signin.test.js'],
  ['--test', 'tests/audit-51-twitch-pending-capacity.test.js', 'tests/bgm-lightweight-playlist.test.js', 'tests/bgm-refresh-stability.test.js', 'tests/controller-collection-overflow.test.js', 'tests/controller-collections-reconnect.test.js', 'tests/custom-template-import-outcomes.test.js', 'tests/ffmpeg-system-check-reasons.test.js', 'tests/font-picker-status.test.js', 'tests/font-scanner-retry.test.js', 'tests/home-lyric-countdown.test.js', 'tests/karaoke-style-frame-snapshot.test.js', 'tests/library-membership-refresh.test.js', 'tests/library-saved-playlist-create.test.js', 'tests/library-missing-cancel-focus.test.js', 'tests/library-practice-readiness.test.js', 'tests/library-refresh-response.test.js', 'tests/library-single-separation-start.test.js', 'tests/loudness-backfill-stale-file.test.js', 'tests/lyrics-reclean-locked-store.test.js', 'tests/lyrics-timeline-disconnected.test.js', 'tests/lyrics-upgrade-manual-race.test.js', 'tests/manual-xieyin-pending-romanization.test.js', 'tests/media-storage-migration-diagnostics.test.js', 'tests/missing-audio-timeout.test.js', 'tests/obs-launcher-clipboard.test.js', 'tests/obs-launcher-drag-status.test.js', 'tests/offset-send-feedback.test.js', 'tests/practice-guide-lookup-ux.test.js', 'tests/practice-input-error-ux.test.js', 'tests/practice-model-install-diagnostics.test.js', 'tests/practice-prep-import-ux.test.js', 'tests/setlist-get-once.test.js', 'tests/state-explicit-empty-progress.test.js', 'tests/youtube-import-cancel-ui.test.js', 'tests/youtube-next-cue-identity.test.js', 'tests/youtube-search-invalid-submission.test.js', 'tests/alert-obs-trial-status.test.js', 'tests/auto-sync-separation-reply.test.js', 'tests/diagnostic-export-status.test.js', 'tests/feedback-reviewed-snapshot.test.js', 'tests/ffmpeg-conversion-diagnostic.test.js', 'tests/ffmpeg-install-diagnostic.test.js', 'tests/home-lyric-marker-click-index.test.js', 'tests/home-lyric-marker-content.test.js', 'tests/home-lyric-marker-seek.test.js', 'tests/home-separation-start-status.test.js', 'tests/jizura-retired-side-measure.test.js', 'tests/local-audio-failure-diagnostics.test.js', 'tests/local-audio-upload-limits.test.js', 'tests/missing-audio-source-lookup.test.js', 'tests/practice-separation-start-ux.test.js', 'tests/public-request-approve-feedback.test.js', 'tests/public-request-postcard-ui.test.js', 'tests/session-refresh-confirmation.test.js', 'tests/webgpu-model-error.test.js', 'tests/ytdlp-import-diagnostics.test.js', 'tests/separation-timing.test.js', 'tests/youtube-unreachable.test.js', 'tests/player-mode.test.js', 'tests/player-mode-panel.test.js', 'tests/player-mode-requests.test.js', 'tests/player-mode-account.test.js', 'tests/player-mode-covers.test.js', 'tests/player-playlist-covers.test.js', 'tests/account-retry-live.test.js', 'tests/player-mode-recommendations.test.js', 'tests/player-instant-play.test.js', 'tests/youtube-account-store.test.js', 'tests/youtube-account-playlists.test.js', 'tests/youtube-account-signin.test.js'],
  ['--test', 'tests/audit-51-twitch-pending-capacity.test.js', 'tests/bgm-lightweight-playlist.test.js', 'tests/bgm-refresh-stability.test.js', 'tests/controller-collection-overflow.test.js', 'tests/controller-collections-reconnect.test.js', 'tests/custom-template-import-outcomes.test.js', 'tests/ffmpeg-system-check-reasons.test.js', 'tests/font-picker-status.test.js', 'tests/font-scanner-retry.test.js', 'tests/home-lyric-countdown.test.js', 'tests/karaoke-style-frame-snapshot.test.js', 'tests/library-membership-refresh.test.js', 'tests/library-missing-cancel-focus.test.js', 'tests/library-practice-readiness.test.js', 'tests/library-refresh-response.test.js', 'tests/library-single-separation-start.test.js', 'tests/loudness-backfill-stale-file.test.js', 'tests/lyrics-reclean-locked-store.test.js', 'tests/lyrics-timeline-disconnected.test.js', 'tests/lyrics-upgrade-manual-race.test.js', 'tests/manual-xieyin-pending-romanization.test.js', 'tests/media-storage-migration-diagnostics.test.js', 'tests/missing-audio-timeout.test.js', 'tests/obs-launcher-clipboard.test.js', 'tests/obs-launcher-drag-status.test.js', 'tests/offset-send-feedback.test.js', 'tests/practice-guide-lookup-ux.test.js', 'tests/practice-input-error-ux.test.js', 'tests/practice-model-install-diagnostics.test.js', 'tests/practice-prep-import-ux.test.js', 'tests/setlist-get-once.test.js', 'tests/state-explicit-empty-progress.test.js', 'tests/youtube-import-cancel-ui.test.js', 'tests/youtube-next-cue-identity.test.js', 'tests/youtube-search-invalid-submission.test.js', 'tests/alert-obs-trial-status.test.js', 'tests/auto-sync-separation-reply.test.js', 'tests/diagnostic-export-status.test.js', 'tests/feedback-reviewed-snapshot.test.js', 'tests/ffmpeg-conversion-diagnostic.test.js', 'tests/ffmpeg-install-diagnostic.test.js', 'tests/home-lyric-marker-click-index.test.js', 'tests/home-lyric-marker-content.test.js', 'tests/home-lyric-marker-seek.test.js', 'tests/home-separation-start-status.test.js', 'tests/jizura-retired-side-measure.test.js', 'tests/local-audio-failure-diagnostics.test.js', 'tests/local-audio-upload-limits.test.js', 'tests/missing-audio-source-lookup.test.js', 'tests/practice-separation-start-ux.test.js', 'tests/public-request-approve-feedback.test.js', 'tests/public-request-postcard-ui.test.js', 'tests/session-refresh-confirmation.test.js', 'tests/webgpu-model-error.test.js', 'tests/ytdlp-import-diagnostics.test.js', 'tests/ytdlp-missing.test.js', 'tests/separation-timing.test.js', 'tests/youtube-unreachable.test.js', 'tests/player-mode.test.js', 'tests/player-mode-panel.test.js', 'tests/player-mode-seek-owner.test.js', 'tests/player-mode-requests.test.js', 'tests/player-mode-account.test.js', 'tests/player-mode-covers.test.js', 'tests/player-playlist-covers.test.js', 'tests/account-retry-live.test.js', 'tests/player-mode-recommendations.test.js', 'tests/player-instant-play.test.js', 'tests/youtube-account-store.test.js', 'tests/youtube-account-playlists.test.js', 'tests/youtube-account-signin.test.js'],
  ['--test', 'tests/audit-51-twitch-pending-capacity.test.js', 'tests/bgm-lightweight-playlist.test.js', 'tests/bgm-refresh-stability.test.js', 'tests/controller-collection-overflow.test.js', 'tests/controller-collections-reconnect.test.js', 'tests/custom-template-import-outcomes.test.js', 'tests/ffmpeg-system-check-reasons.test.js', 'tests/font-picker-status.test.js', 'tests/font-scanner-retry.test.js', 'tests/home-lyric-countdown.test.js', 'tests/karaoke-style-frame-snapshot.test.js', 'tests/library-membership-refresh.test.js', 'tests/library-missing-cancel-focus.test.js', 'tests/library-practice-readiness.test.js', 'tests/library-refresh-response.test.js', 'tests/library-single-separation-start.test.js', 'tests/loudness-backfill-stale-file.test.js', 'tests/lyrics-reclean-locked-store.test.js', 'tests/lyrics-timeline-disconnected.test.js', 'tests/lyrics-upgrade-manual-race.test.js', 'tests/manual-xieyin-pending-romanization.test.js', 'tests/media-storage-migration-diagnostics.test.js', 'tests/missing-audio-timeout.test.js', 'tests/obs-launcher-clipboard.test.js', 'tests/obs-launcher-drag-status.test.js', 'tests/offset-send-feedback.test.js', 'tests/practice-guide-lookup-ux.test.js', 'tests/practice-input-error-ux.test.js', 'tests/practice-model-install-diagnostics.test.js', 'tests/practice-prep-import-ux.test.js', 'tests/setlist-get-once.test.js', 'tests/state-explicit-empty-progress.test.js', 'tests/youtube-import-cancel-ui.test.js', 'tests/youtube-next-cue-identity.test.js', 'tests/youtube-search-invalid-submission.test.js', 'tests/alert-obs-trial-status.test.js', 'tests/auto-sync-separation-reply.test.js', 'tests/diagnostic-export-status.test.js', 'tests/feedback-reviewed-snapshot.test.js', 'tests/ffmpeg-conversion-diagnostic.test.js', 'tests/ffmpeg-install-diagnostic.test.js', 'tests/home-lyric-marker-click-index.test.js', 'tests/home-lyric-marker-content.test.js', 'tests/home-lyric-marker-seek.test.js', 'tests/home-separation-start-status.test.js', 'tests/jizura-retired-side-measure.test.js', 'tests/local-audio-failure-diagnostics.test.js', 'tests/local-audio-upload-limits.test.js', 'tests/missing-audio-source-lookup.test.js', 'tests/practice-separation-start-ux.test.js', 'tests/public-request-approve-feedback.test.js', 'tests/public-request-postcard-ui.test.js', 'tests/session-refresh-confirmation.test.js', 'tests/webgpu-model-error.test.js', 'tests/ytdlp-import-diagnostics.test.js', 'tests/ytdlp-missing.test.js', 'tests/separation-timing.test.js', 'tests/youtube-unreachable.test.js', 'tests/player-mode.test.js', 'tests/player-mode-panel.test.js', 'tests/player-cache-clear-feedback.test.js', 'tests/player-mode-requests.test.js', 'tests/player-mode-account.test.js', 'tests/player-mode-covers.test.js', 'tests/player-playlist-covers.test.js', 'tests/account-retry-live.test.js', 'tests/player-mode-recommendations.test.js', 'tests/player-instant-play.test.js', 'tests/youtube-account-store.test.js', 'tests/youtube-account-playlists.test.js', 'tests/youtube-account-signin.test.js'],
  ['--test', 'tests/audit-51-twitch-pending-capacity.test.js', 'tests/bgm-lightweight-playlist.test.js', 'tests/bgm-refresh-stability.test.js', 'tests/controller-collection-overflow.test.js', 'tests/controller-collections-reconnect.test.js', 'tests/controller-playlist-press-owner.test.js', 'tests/custom-template-import-outcomes.test.js', 'tests/ffmpeg-system-check-reasons.test.js', 'tests/font-picker-status.test.js', 'tests/font-scanner-retry.test.js', 'tests/home-lyric-countdown.test.js', 'tests/karaoke-style-frame-snapshot.test.js', 'tests/library-membership-refresh.test.js', 'tests/library-missing-cancel-focus.test.js', 'tests/library-practice-readiness.test.js', 'tests/library-refresh-response.test.js', 'tests/library-single-separation-start.test.js', 'tests/loudness-backfill-stale-file.test.js', 'tests/lyrics-reclean-locked-store.test.js', 'tests/lyrics-timeline-disconnected.test.js', 'tests/lyrics-upgrade-manual-race.test.js', 'tests/manual-xieyin-pending-romanization.test.js', 'tests/media-storage-migration-diagnostics.test.js', 'tests/missing-audio-timeout.test.js', 'tests/obs-launcher-clipboard.test.js', 'tests/obs-launcher-drag-status.test.js', 'tests/offset-send-feedback.test.js', 'tests/practice-guide-lookup-ux.test.js', 'tests/practice-input-error-ux.test.js', 'tests/practice-model-install-diagnostics.test.js', 'tests/practice-prep-import-ux.test.js', 'tests/setlist-get-once.test.js', 'tests/state-explicit-empty-progress.test.js', 'tests/youtube-import-cancel-ui.test.js', 'tests/youtube-next-cue-identity.test.js', 'tests/youtube-search-invalid-submission.test.js', 'tests/alert-obs-trial-status.test.js', 'tests/auto-sync-separation-reply.test.js', 'tests/diagnostic-export-status.test.js', 'tests/feedback-reviewed-snapshot.test.js', 'tests/ffmpeg-conversion-diagnostic.test.js', 'tests/ffmpeg-install-diagnostic.test.js', 'tests/home-lyric-marker-click-index.test.js', 'tests/home-lyric-marker-content.test.js', 'tests/home-lyric-marker-seek.test.js', 'tests/home-separation-start-status.test.js', 'tests/jizura-retired-side-measure.test.js', 'tests/local-audio-failure-diagnostics.test.js', 'tests/local-audio-upload-limits.test.js', 'tests/missing-audio-source-lookup.test.js', 'tests/practice-separation-start-ux.test.js', 'tests/public-request-approve-feedback.test.js', 'tests/public-request-postcard-ui.test.js', 'tests/session-refresh-confirmation.test.js', 'tests/webgpu-model-error.test.js', 'tests/ytdlp-import-diagnostics.test.js', 'tests/ytdlp-missing.test.js', 'tests/separation-timing.test.js', 'tests/youtube-unreachable.test.js', 'tests/player-mode.test.js', 'tests/player-mode-panel.test.js', 'tests/player-mode-requests.test.js', 'tests/player-mode-account.test.js', 'tests/player-mode-covers.test.js', 'tests/player-playlist-covers.test.js', 'tests/account-retry-live.test.js', 'tests/player-mode-recommendations.test.js', 'tests/player-instant-play.test.js', 'tests/youtube-account-store.test.js', 'tests/youtube-account-playlists.test.js', 'tests/youtube-account-signin.test.js'],

  ['--test', 'tests/audit-51-twitch-pending-capacity.test.js', 'tests/twitch-reject-confirmation-scope.test.js', 'tests/bgm-lightweight-playlist.test.js', 'tests/bgm-refresh-stability.test.js', 'tests/controller-collection-overflow.test.js', 'tests/controller-collections-reconnect.test.js', 'tests/custom-template-import-outcomes.test.js', 'tests/ffmpeg-system-check-reasons.test.js', 'tests/font-picker-status.test.js', 'tests/font-scanner-retry.test.js', 'tests/home-lyric-countdown.test.js', 'tests/karaoke-style-frame-snapshot.test.js', 'tests/library-membership-refresh.test.js', 'tests/library-missing-cancel-focus.test.js', 'tests/library-practice-readiness.test.js', 'tests/library-refresh-response.test.js', 'tests/library-single-separation-start.test.js', 'tests/loudness-backfill-stale-file.test.js', 'tests/lyrics-reclean-locked-store.test.js', 'tests/lyrics-timeline-disconnected.test.js', 'tests/lyrics-upgrade-manual-race.test.js', 'tests/manual-xieyin-pending-romanization.test.js', 'tests/media-storage-migration-diagnostics.test.js', 'tests/missing-audio-timeout.test.js', 'tests/obs-launcher-clipboard.test.js', 'tests/obs-launcher-drag-status.test.js', 'tests/offset-send-feedback.test.js', 'tests/practice-guide-lookup-ux.test.js', 'tests/practice-input-error-ux.test.js', 'tests/practice-model-install-diagnostics.test.js', 'tests/practice-prep-import-ux.test.js', 'tests/setlist-get-once.test.js', 'tests/state-explicit-empty-progress.test.js', 'tests/youtube-import-cancel-ui.test.js', 'tests/youtube-next-cue-identity.test.js', 'tests/youtube-search-invalid-submission.test.js', 'tests/alert-obs-trial-status.test.js', 'tests/auto-sync-separation-reply.test.js', 'tests/diagnostic-export-status.test.js', 'tests/feedback-reviewed-snapshot.test.js', 'tests/ffmpeg-conversion-diagnostic.test.js', 'tests/ffmpeg-install-diagnostic.test.js', 'tests/home-lyric-marker-click-index.test.js', 'tests/home-lyric-marker-content.test.js', 'tests/home-lyric-marker-seek.test.js', 'tests/home-separation-start-status.test.js', 'tests/jizura-retired-side-measure.test.js', 'tests/local-audio-failure-diagnostics.test.js', 'tests/local-audio-upload-limits.test.js', 'tests/missing-audio-source-lookup.test.js', 'tests/practice-separation-start-ux.test.js', 'tests/public-request-approve-feedback.test.js', 'tests/public-request-postcard-ui.test.js', 'tests/session-refresh-confirmation.test.js', 'tests/webgpu-model-error.test.js', 'tests/ytdlp-import-diagnostics.test.js', 'tests/separation-timing.test.js', 'tests/youtube-unreachable.test.js', 'tests/player-mode.test.js', 'tests/player-mode-panel.test.js', 'tests/player-mode-requests.test.js', 'tests/player-mode-account.test.js', 'tests/player-mode-covers.test.js', 'tests/player-playlist-covers.test.js', 'tests/account-retry-live.test.js', 'tests/player-mode-recommendations.test.js', 'tests/player-instant-play.test.js', 'tests/youtube-account-store.test.js', 'tests/youtube-account-playlists.test.js', 'tests/youtube-account-signin.test.js'],
  ['--test', 'tests/audit-51-twitch-pending-capacity.test.js', 'tests/bgm-lightweight-playlist.test.js', 'tests/bgm-refresh-stability.test.js', 'tests/controller-collection-overflow.test.js', 'tests/controller-collections-reconnect.test.js', 'tests/custom-template-import-outcomes.test.js', 'tests/ffmpeg-system-check-reasons.test.js', 'tests/font-picker-status.test.js', 'tests/font-scanner-retry.test.js', 'tests/home-lyric-countdown.test.js', 'tests/karaoke-style-frame-snapshot.test.js', 'tests/library-membership-refresh.test.js', 'tests/library-missing-cancel-focus.test.js', 'tests/library-practice-readiness.test.js', 'tests/library-refresh-response.test.js', 'tests/library-single-separation-start.test.js', 'tests/loudness-backfill-stale-file.test.js', 'tests/lyrics-reclean-locked-store.test.js', 'tests/lyrics-timeline-disconnected.test.js', 'tests/lyrics-upgrade-manual-race.test.js', 'tests/manual-xieyin-pending-romanization.test.js', 'tests/media-storage-migration-diagnostics.test.js', 'tests/missing-audio-timeout.test.js', 'tests/obs-launcher-clipboard.test.js', 'tests/obs-launcher-drag-status.test.js', 'tests/offset-send-feedback.test.js', 'tests/practice-guide-lookup-ux.test.js', 'tests/practice-input-error-ux.test.js', 'tests/practice-model-install-diagnostics.test.js', 'tests/practice-prep-import-ux.test.js', 'tests/setlist-get-once.test.js', 'tests/state-explicit-empty-progress.test.js', 'tests/youtube-import-cancel-ui.test.js', 'tests/youtube-next-cue-identity.test.js', 'tests/youtube-search-invalid-submission.test.js', 'tests/alert-obs-trial-status.test.js', 'tests/auto-sync-separation-reply.test.js', 'tests/diagnostic-export-status.test.js', 'tests/feedback-reviewed-snapshot.test.js', 'tests/ffmpeg-conversion-diagnostic.test.js', 'tests/ffmpeg-install-diagnostic.test.js', 'tests/playback-decode-seek.test.js', 'tests/home-lyric-marker-click-index.test.js', 'tests/home-lyric-marker-content.test.js', 'tests/home-lyric-marker-seek.test.js', 'tests/home-separation-start-status.test.js', 'tests/jizura-retired-side-measure.test.js', 'tests/local-audio-failure-diagnostics.test.js', 'tests/local-audio-upload-limits.test.js', 'tests/missing-audio-source-lookup.test.js', 'tests/practice-separation-start-ux.test.js', 'tests/public-request-approve-feedback.test.js', 'tests/public-request-postcard-ui.test.js', 'tests/session-refresh-confirmation.test.js', 'tests/webgpu-model-error.test.js', 'tests/ytdlp-import-diagnostics.test.js', 'tests/separation-timing.test.js', 'tests/youtube-unreachable.test.js', 'tests/player-mode.test.js', 'tests/player-mode-panel.test.js', 'tests/player-mode-requests.test.js', 'tests/player-mode-account.test.js', 'tests/player-mode-covers.test.js', 'tests/player-playlist-covers.test.js', 'tests/account-retry-live.test.js', 'tests/player-mode-recommendations.test.js', 'tests/player-instant-play.test.js', 'tests/youtube-account-store.test.js', 'tests/youtube-account-playlists.test.js', 'tests/youtube-account-signin.test.js'],
  ['--test', 'tests/lyric-word-timing.test.js', 'tests/lyrics-editor-survival.test.js'],
  ['--test', 'tests/live-prep-wave-visibility.test.js', 'tests/lyrics-lrcred.test.js', 'tests/lyrics-picker-progressive.test.js', 'tests/lyrics-picker-progressive-ui.test.js'],
  ['--test', 'tests/prompter-seek-highlight.test.js'],
  ['--test', 'tests/lyrics-lrcred.test.js', 'tests/lyrics-picker-progressive.test.js', 'tests/lyrics-picker-progressive-ui.test.js'],
  ['--test', 'tests/audio-viz.test.js'],
  ['--test', 'tests/json-store-peek.test.js'],
  ['--test', 'tests/sealed-credential-file.test.js'],
  ['--test', 'tests/credential-vault.test.js'],
  ['--test', 'tests/credential-wiring.test.js'],
  ['--test', 'tests/shell-entry.test.js'],
  ['--test', 'tests/credential-notice.test.js'],
  ['--test', 'tests/state-save-read-failure.test.js'],
  ['--test', 'tests/credential-vault-e2e.test.js'],
  ['--test', 'tests/startup-critical-path.test.js', 'tests/startup-ui-audit.test.js', 'tests/shell-health-identity.test.js', 'tests/library-restore-memory.test.js', 'tests/playlist-export-list-entries.test.js'],
  ['--test', 'tests/historical-playback-properties.test.js', 'tests/historical-playback-display-properties.test.js', 'tests/historical-playback-output-properties.test.js', 'tests/historical-playback-state-properties.test.js', 'tests/historical-setlist-properties.test.js', 'tests/historical-lyrics-properties.test.js'],
  ['--test', 'tests/backup-restore.test.js'],
  ['--test', 'tests/setlist-single-mode.test.js'],
  ['--test', 'tests/feedback-diagnostics-expanded.test.js'],
];

const root = path.join(__dirname, '..');

function main() {
  for (const args of STEPS) {
    const result = spawnSync(process.execPath, args, { cwd: root, stdio: 'inherit', env: process.env });
    if (result.error) {
      console.error(`[test-suite] 無法執行 node ${args.join(' ')}：${result.error.message}`);
      return 1;
    }
    if (result.status !== 0) {
      console.error(`[test-suite] 失敗於：node ${args.join(' ')}（結束碼 ${result.status}${result.signal ? `，訊號 ${result.signal}` : ''}）`);
      return result.status || 1;
    }
  }
  return 0;
}

if (require.main === module) process.exitCode = main();

module.exports = { STEPS };
