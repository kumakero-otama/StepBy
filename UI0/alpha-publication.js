"use strict";
(() => {
  if (window.APP_CONFIG?.ENVIRONMENT !== "alpha") return;
  const lang = document.documentElement.lang.split("-")[0];
  const copy = ({
    en: {
      title:"New record visibility", tactile:"Tactile paving: publish in StepBy",
      location:"Place reports: publish in StepBy", point:"Publish in StepBy",
      hint:"Changes apply only to new records.", loading:"Loading visibility settings…",
      failure:"Could not load visibility settings. Try again before posting.",
      review:"Check the visibility setting, then press Post again.",
      saved:"Saved.", failedSave:"Could not save visibility settings. Try again.",
      media:"Remove the photos or choose to publish. Private photos are not supported yet."
    },
    hi: {
      title:"नए रिकॉर्ड की दृश्यता", tactile:"स्पर्शनीय फ़र्श: StepBy में प्रकाशित करें",
      location:"स्थान रिपोर्ट: StepBy में प्रकाशित करें", point:"StepBy में प्रकाशित करें",
      hint:"बदलाव केवल नए रिकॉर्ड पर लागू होंगे।", loading:"दृश्यता सेटिंग लोड हो रही हैं…",
      failure:"दृश्यता सेटिंग लोड नहीं हुई। पोस्ट करने से पहले फिर कोशिश करें।",
      review:"दृश्यता सेटिंग जाँचें, फिर पोस्ट करें।",
      saved:"सहेजा गया।", failedSave:"दृश्यता सेटिंग सहेजी नहीं गई। फिर कोशिश करें।",
      media:"फ़ोटो हटाएँ या प्रकाशित करें। निजी फ़ोटो अभी उपलब्ध नहीं हैं।"
    }
  })[lang] || {
    title:"新しい記録の公開設定", tactile:"点字ブロックをStepByに公開する",
    location:"地点情報をStepByに公開する", point:"StepByに公開する",
    hint:"変更はこれから保存する記録にだけ適用されます。", loading:"公開設定を読み込み中…",
    failure:"公開設定を取得できませんでした。もう一度お試しください。",
    review:"公開設定を確認してから、もう一度「投稿する」を押してください。",
    saved:"保存しました。", failedSave:"公開設定を保存できませんでした。もう一度お試しください。",
    media:"写真を外すか、公開を選んでください。非公開の写真にはまだ対応していません。"
  };
  async function getDefaults() {
    const response = await window.AuthToken.authFetch("/api/alpha-sharing/defaults", {cache:"no-store"});
    if (!response.ok) throw new Error(copy.failure);
    const data = await response.json();
    if (![0,2].includes(data.tactile_level) || ![0,1].includes(data.location_level) ||
        typeof data.is_pro !== "boolean") throw new Error(copy.failure);
    return data;
  }
  function toggle(labelText) {
    const row = document.createElement("label");
    row.style.cssText = "display:flex;align-items:center;gap:.5em;padding:.25em 0";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.style.accentColor = "#238c80";
    input.disabled = true;
    row.append(input, labelText);
    return { row, input };
  }
  function status() {
    const node = document.createElement("p");
    node.setAttribute("role", "status");
    return node;
  }
  const settingsMount = document.getElementById("alpha-publication-settings");
  if (settingsMount) {
    settingsMount.hidden = true;
    void getDefaults().then(data => {settingsMount.hidden = !data.is_pro;}).catch(() => {});
    const panel = document.createElement("details");
    const title = document.createElement("summary");
    title.textContent = copy.title;
    const hint = document.createElement("p");
    hint.textContent = copy.hint;
    const tactile = toggle(copy.tactile);
    const location = toggle(copy.location);
    const feedback = status();
    const save = document.createElement("button");
    save.type = "button";
    save.textContent = ({en:"Save",hi:"सहेजें"})[lang] || "保存";
    save.disabled = true;
    panel.append(title, hint, tactile.row, location.row, save, feedback);
    settingsMount.append(panel);
    let isPro = false;
    let busy = false;
    const disable = value => {
      tactile.input.disabled = value || !isPro;
      location.input.disabled = save.disabled = value;
    };
    panel.addEventListener("toggle", async () => {
      if (!panel.open || busy) return;
      busy = true;
      disable(true);
      feedback.textContent = copy.loading;
      try {
        const data = await getDefaults();
        isPro = data.is_pro;
        settingsMount.hidden = !isPro;
        tactile.input.checked = data.tactile_level === 2;
        location.input.checked = data.location_level === 1;
        disable(false);
        feedback.textContent = "";
      } catch { feedback.textContent = copy.failure; }
      finally { busy = false; }
    });
    save.addEventListener("click", async () => {
      if (busy || !isPro) return;
      busy = true;
      disable(true);
      try {
        const response = await window.AuthToken.authFetch("/api/alpha-sharing/defaults", {
          method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({
            tactileLevel: !isPro || tactile.input.checked ? 2 : 0,
            locationLevel: location.input.checked ? 1 : 0
          })
        });
        if (!response.ok) throw new Error(copy.failedSave);
        feedback.textContent = copy.saved;
      } catch { feedback.textContent = copy.failedSave; }
      finally { busy = false; disable(false); }
    });
  }

  function sharePicker() {
    const share = document.createElement("select");
    const shareLabel = document.createElement("label");
    shareLabel.append(document.createTextNode(document.documentElement.lang === "ja" ? "共有先（任意） " : "Share with (optional) "), share);
    share.add(new Option(document.documentElement.lang === "ja" ? "指定しない" : "None", ""));
    void window.AuthToken.authFetch("/api/alpha-sharing/users?q=").then(async response => {
      if (!response.ok) return;
      for (const user of (await response.json()).users) if (user.bookmarked && !user.blocked) {
        share.add(new Option(user.username, String(user.id)));
      }
    }).catch(() => {});
    return {share,shareLabel};
  }

  const pointMount = document.getElementById("alpha-point-publication");
  if (pointMount) {
    const point = toggle(copy.point);
    const feedback = status();
    const {share,shareLabel} = sharePicker();
    pointMount.append(point.row, shareLabel, feedback);
    point.row.hidden = shareLabel.hidden = true;
    // Inline flex would override the hidden UA stylesheet.
    point.row.style.display = "none";
    let isPro = null;
    let ready;
    function prepare() {
      if (!ready) {
        feedback.textContent = copy.loading;
        ready = getDefaults().then(data => {
          isPro = data.is_pro;
          point.row.hidden = shareLabel.hidden = !isPro;
          point.row.style.display = isPro ? "flex" : "none";
          point.input.checked = data.location_level === 1;
          point.input.disabled = false;
          feedback.textContent = "";
          return true;
        }).catch(() => {
          ready = undefined;
          feedback.textContent = copy.failure;
          return false;
        });
      }
      return ready;
    }
    window.StepByAlphaPointPublication = async imageCount => {
      if (isPro === false) return {};
      if (point.input.disabled) {
        const loaded = await prepare();
        if (isPro === false) return {};
        // 読み込み待ちの押下で、まだ画面で確認していない公開設定を確定しない。
        throw new Error(loaded ? copy.review : copy.failure);
      }
      const level = point.input.checked ? 1 : 0;
      if (level === 0 && imageCount) throw new Error(copy.media);
      return {publicationLevel:level,...(share.value ? {sharePeerId:share.value} : {})};
    };
    void prepare();
  }

  const traceMount = document.getElementById("alpha-trace-publication");
  if (traceMount) {
    window.StepByAlphaTracePublication = isPro => {
      const {share,shareLabel} = sharePicker();
      share.id = "alpha-trace-share-peer";
      if (!isPro) {
        traceMount.replaceChildren(shareLabel);
        return Promise.resolve(() => 2);
      }
      // チェック欄は保存する記録ごとに初期化し、前回の選択を引き継がない。
      const selected = toggle(copy.point);
      selected.row.dataset.alphaTracePublic = "true";
      const feedback = status();
      feedback.textContent = copy.loading;
      traceMount.replaceChildren(selected.row, shareLabel, feedback);
      return getDefaults().then(data => {
        if (!data.is_pro) throw new Error(copy.failure);
        selected.input.checked = data.tactile_level === 2;
        selected.input.disabled = false;
        feedback.textContent = "";
        return () => selected.input.checked ? 2 : 0;
      }).catch(() => {
        feedback.textContent = copy.failure;
        return null;
      });
    };
  }
})();
