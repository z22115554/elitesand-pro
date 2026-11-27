這個資料夾裡的金鑰「只給自動測試與開發示範用」，私鑰刻意公開放在倉庫裡。

- test-signing-private.hex（PKCS#8 DER 的 hex） / test-signing-public.hex：測試金鑰（keyId: test-only-do-not-ship）
- 程式只在同時符合以下條件時才信任它（見 server/services/custom-template-trust.js）：
    1. 環境變數 ELITESAND_CUSTOM_TEMPLATE_TEST_TRUST=1
    2. 不是安裝版（ELITESAND_PACKAGED 不是 1）
    3. 原始碼目錄裡有這個 .hex 檔（打包時 tests/ 不會被帶進安裝檔）
- 絕對不要把正式模板用這把金鑰簽；也不要把它的公鑰加進 TRUSTED_KEYS。
- tests/custom-template-*.test.js 會檢查正式程式碼裡沒有出現這把公鑰。
