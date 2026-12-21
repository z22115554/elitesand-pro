// SPDX-License-Identifier: MPL-2.0
'use strict';

// 人聲設定檔（Profile）系統：格式與驗證、儲存（原子寫入、歷史、匯入匯出、出廠）、
// 套用到引擎（健康檢查、失敗自動回退、最後良好）、自動切換規則引擎。說明見 PROFILES.txt。
const schema = require('./profile-schema');
const store = require('./profile-store');
const { ProfileManager } = require('./profile-manager');
const automation = require('./automation');

module.exports = { ...schema, ...store, ProfileManager, ...automation };
