'use strict';

// Methods keep their original receiver and shared dependency instances.
const { fetchWithTimeout, log, OAUTH_TOKEN, OAUTH_DEVICE, OAUTH_VALIDATE, OAUTH_REVOKE, HELIX, REQUIRED_SCOPES, FOLLOW_SCOPE, fetchOAuth, REDEMPTION_SCOPE, HELIX_TIMEOUT_MS } = require('./shared');

function isPermanentRefreshFailure(status, data) {
  return (status === 400 || status === 401) && [data?.message, data?.error]
    .some(value => /^(?:invalid refresh token|invalid_grant)$/i.test(String(value || '').trim()));
}

function makeAuthError(message, code) {
  const err = new Error(message);
  err.code = code;
  err.permanentAuthFailure = true;
  return err;
}

module.exports = {
  hasScope(scope) {
    return Array.isArray(this.auth?.scopes) && this.auth.scopes.includes(scope);
  },

  configured() {
    return !!this.config.twitchClientId;
  },

  async beginAuthorization() {
    if (!this.configured()) throw new Error('尚未設定 Twitch Client ID');
    if (this.deviceAuthorization) return this.publicDeviceAuthorization();
    const attempt = this.deviceAuthorizationAttempt = {};
    // 取得裝置碼與輪詢必須使用同一組授權，即使期間面板上的開關改變。
    const scopes = [...REQUIRED_SCOPES, ...(this.isFollowEnabled() ? [FOLLOW_SCOPE] : []), ...this.audienceScopes()].join(' ');
    const body = new URLSearchParams({
      client_id: this.config.twitchClientId,
      scopes,
    });
    const response = await fetchOAuth(OAUTH_DEVICE, {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body,
    });
    const data = await response.json();
    if (this.closed || this.deviceAuthorizationAttempt !== attempt) throw new Error('Twitch 授權驗證失敗');
    if (!response.ok || !data.device_code || !data.user_code || !data.verification_uri) {
      throw new Error(`無法開始 Twitch 授權：${data.message || response.status}`);
    }
    this.deviceAuthorization = {
      scopes,
      deviceCode: data.device_code,
      userCode: data.user_code,
      verificationUri: data.verification_uri,
      expiresAt: Date.now() + Number(data.expires_in || 0) * 1000,
      intervalMs: Math.max(5, Number(data.interval || 5)) * 1000,
    };
    this.pollDeviceAuthorization();
    return this.publicDeviceAuthorization();
  },

  publicDeviceAuthorization() {
    if (!this.deviceAuthorization) return null;
    return {
      userCode: this.deviceAuthorization.userCode,
      verificationUri: this.deviceAuthorization.verificationUri,
    };
  },

  async pollDeviceAuthorization() {
    const pending = this.deviceAuthorization;
    if (!pending || this.closed) return;
    const current = () => !this.closed && this.deviceAuthorization === pending;
    if (Date.now() >= pending.expiresAt) {
      this.deviceAuthorization = null;
      log.warn('Twitch Device Code 已過期，請從面板重新開始授權');
      return;
    }
    const body = new URLSearchParams({
      client_id: this.config.twitchClientId,
      scope: pending.scopes,
      device_code: pending.deviceCode,
      grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
    });
    try {
      const response = await fetchOAuth(OAUTH_TOKEN, {
        method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body,
      });
      const data = await response.json();
      if (!current()) return;
      if (response.ok && data.access_token) {
        try { await this.saveValidatedToken(data, current); }
        catch (error) {
          if (current()) this.deviceAuthorization = null;
          throw error;
        }
        if (!current()) return;
        this.deviceAuthorization = null;
        this.disconnectEventSub();
        this.connectEventSub();
        return;
      }
      if (data.message === 'slow_down') pending.intervalMs += 5000;
      if (!['authorization_pending', 'slow_down'].includes(data.message)) {
        this.deviceAuthorization = null;
        log.warn(`Twitch Device Code 授權失敗：${data.message || response.status}`);
        return;
      }
    } catch (err) {
      log.warn(`Twitch Device Code 輪詢失敗：${err.message}`);
    }
    if (current()) setTimeout(() => { if (current()) this.pollDeviceAuthorization(); }, pending.intervalMs);
  },

  markAuthorizationRequired(reason = 'Twitch 授權已失效，請重新連接 Twitch') {
    this.authNeedsReauth = true;
    this.disconnectEventSub(String(reason || '').slice(0, 240));
  },

  async refreshToken() {
    if (this.closed || this.authNeedsReauth) throw makeAuthError('Twitch 授權已失效，請重新連接 Twitch', 'TWITCH_AUTH_INVALID');
    if (this.tokenRefreshInFlight) return this.tokenRefreshInFlight;
    this.tokenRefreshInFlight = this._refreshToken();
    try { return await this.tokenRefreshInFlight; }
    finally { this.tokenRefreshInFlight = null; }
  },

  async _refreshToken() {
    if (!this.auth || !this.auth.refreshToken) {
      const msg = '沒有可更新的 Twitch 授權，請重新連線';
      this.markAuthorizationRequired(msg);
      throw makeAuthError(msg, 'TWITCH_AUTH_INVALID');
    }
    // Disconnecting or replacing the account invalidates both slow OAuth replies,
    // including an old invalid_grant received after a successful sign-in.
    const auth = this.auth;
    const current = () => !this.closed && this.auth === auth;
    const body = new URLSearchParams({
      client_id: this.config.twitchClientId,
      grant_type: 'refresh_token',
      refresh_token: auth.refreshToken,
    });
    const response = await fetchOAuth(OAUTH_TOKEN, {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body,
    });
    const data = await response.json().catch(() => ({}));
    if (!current()) throw new Error('Twitch 授權驗證失敗');
    if (!response.ok || !data.access_token) {
      const msg = `Twitch 授權更新失敗：${data.message || response.status}`;
      if (isPermanentRefreshFailure(response.status, data)) {
        this.markAuthorizationRequired(msg);
        throw makeAuthError(msg, 'TWITCH_AUTH_INVALID');
      }
      throw new Error(msg);
    }
    await this.saveValidatedToken(data, current);
  },

  async saveValidatedToken(token, current = () => !this.closed) {
    const response = await fetchOAuth(OAUTH_VALIDATE, { headers: { Authorization: `OAuth ${token.access_token}` } });
    const user = await response.json();
    if (!current() || !response.ok || !user.user_id) throw new Error('Twitch 授權驗證失敗');
    this.authNeedsReauth = false;
    this.lastConnectionError = '';
    this.auth = {
      accessToken: token.access_token,
      refreshToken: token.refresh_token,
      expiresAt: Date.now() + Number(token.expires_in || 0) * 1000,
      scopes: Array.isArray(token.scope) ? token.scope
        : Array.isArray(user.scopes) ? user.scopes
          : Array.isArray(this.auth?.scopes) ? this.auth.scopes : [],
      userId: user.user_id,
      userLogin: user.login || '',
    };
    this.authStore.save(this.auth);
    log.info(`Twitch 已授權頻道：${this.auth.userLogin || this.auth.userId}`);
  },

  async ensureToken() {
    if (!this.configured() || !this.auth || this.authNeedsReauth) return false;
    // 預留 2 分鐘，避免訂閱/回覆聊天時剛好過期。
    if (!this.auth.expiresAt || this.auth.expiresAt - Date.now() < 2 * 60 * 1000) {
      if (!this.ensureRefreshInFlight) {
        this.ensureRefreshInFlight = Promise.resolve().then(() => this.refreshToken())
          .finally(() => { this.ensureRefreshInFlight = null; });
      }
      try { await this.ensureRefreshInFlight; } catch (err) {
        log.warn(err.message);
        return false;
      }
    }
    return true;
  },

  async revokeAccessToken(auth) {
    if (!auth?.accessToken || !this.configured()) return { attempted: false, revoked: false, alreadyInvalid: false };
    const body = new URLSearchParams({ client_id: this.config.twitchClientId, token: auth.accessToken });
    const response = await fetchOAuth(OAUTH_REVOKE, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
      timeout: 5000,
    });
    if (response.ok) return { attempted: true, revoked: true, alreadyInvalid: false };
    if (response.status === 400) return { attempted: true, revoked: false, alreadyInvalid: true };
    throw new Error(`Twitch 解除遠端授權失敗（${response.status}）`);
  },

  async deauthorize({ revoke = (auth) => this.revokeAccessToken(auth) } = {}) {
    const previousAuth = this.auth;
    if (!this.authStore.clear()) {
      throw new Error('無法清除本機 Twitch 授權資料；請確認資料夾權限後再試一次。');
    }
    this.deviceAuthorizationAttempt = null;
    this.deviceAuthorization = null;
    this.auth = null;
    this.audienceAccount = null;
    this.authNeedsReauth = false;
    this.disconnectEventSub();

    let remote = { attempted: false, revoked: false, alreadyInvalid: false };
    let remoteError = '';
    try {
      remote = await revoke(previousAuth);
    } catch (err) {
      remoteError = String(err?.message || '無法連線 Twitch 取消遠端授權');
      log.warn(`本機 Twitch 授權已清除，但遠端撤銷失敗：${remoteError}`);
    }

    return {
      localCleared: true,
      remoteRevoked: !!remote?.revoked,
      remoteAlreadyInvalid: !!remote?.alreadyInvalid,
      remoteError,
      pendingRequestsPreserved: this.pendingRequests.size,
    };
  },

  /**
   * 保存的登入晚到了（啟動時桌面殼還沒空解密，背景問到了）：走跟「啟動時就有保存的登入」一樣的路
   * （start() 會先確認 token 再連 EventSub）。這段期間使用者已經重新登入的話不理它；
   * 確定打不開（value 是 null）時只通知面板更新提示。
   */
  applySavedLogin({ value } = {}) {
    if (this.closed) return;
    if (value && typeof value === 'object' && (!this.auth || this.authNeedsReauth)) {
      this.auth = value;
      this.authNeedsReauth = false;
      this.lastConnectionError = '';
      // 還沒 start() 的話（'idle'）start() 會自己用到它；沒設定 Client ID（'disabled'）就只是記著。
      if (this.connectionState === 'authorization_required') { this.start(); return; }
    }
    this.notifyStatusChange();
  },

  async helix(path, options = {}) {
    const headers = {
      'Client-Id': this.config.twitchClientId,
      Authorization: `Bearer ${this.auth.accessToken}`,
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    };
    return fetchWithTimeout(`${HELIX}${path}`, {
      ...options,
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined,
    }, HELIX_TIMEOUT_MS);
  },

  async requireRedemptionAuthorization() {
    if (!await this.ensureToken()) {
      const msg = 'Twitch 授權已失效，請重新連接 Twitch';
      if (this.authNeedsReauth || !this.auth || !this.configured()) {
        throw makeAuthError(msg, 'TWITCH_AUTH_INVALID');
      }
      throw Object.assign(new Error('Twitch 授權暫時無法驗證，請稍後再試'), { code: 'TWITCH_AUTH_TEMPORARY' });
    }
    if (!this.hasScope(REDEMPTION_SCOPE)) {
      throw makeAuthError('需要重新連接 Twitch，授權忠誠點數管理權限', 'TWITCH_SCOPE_MISSING');
    }
  },
};
