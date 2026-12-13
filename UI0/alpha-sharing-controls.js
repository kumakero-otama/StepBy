"use strict";
(() => {
  if (window.APP_CONFIG?.ENVIRONMENT !== "alpha") return;
  const lang = document.documentElement.lang || "ja";
  const ja = lang === "ja";
  const element = (name,text) => {
    const el = document.createElement(name);
    if (text) el.textContent = text;
    return el;
  };
  function publicationSwitch(text) {
    const row = element("div");
    row.className = "alpha-publication-switch-row";
    const caption = element("span",text);
    const control = element("label");
    control.className = "alpha-publication-switch-control";
    const input = element("input");
    input.type = "checkbox";
    input.setAttribute("role","switch");
    input.setAttribute("aria-label",text);
    const track = element("span");
    track.setAttribute("aria-hidden","true");
    control.append(input,track);
    const group = element("span");
    group.className = "alpha-publication-switch-group";
    const off = element("span","OFF"), on = element("span","ON");
    off.setAttribute("aria-hidden","true");
    on.setAttribute("aria-hidden","true");
    group.append(off,control,on);
    row.append(caption,group);
    return {row,input};
  }
  function recipientSearch({onSelect,onRemove,loadSelected,saved=false,deferInitial=false}) {
    const row=element("div");
    row.className="alpha-recipient-search";
    const input=element("input");
    input.type="search";input.maxLength=50;
    input.placeholder=ja ? "共有先ユーザーを選ぶ" : "Choose a recipient";
    input.setAttribute("aria-label",input.placeholder);
    const results=element("ul"), status=element("p");
    const chips=element("div");
    chips.className="alpha-recipient-chips";
    status.setAttribute("role","status");
    const selected=new Map();
    let sequence=0,timer,candidates=[];
    function renderSelected() {
      chips.replaceChildren();
      for (const [id,user] of selected) {
        const chip=element("button",user.username+" ×");
        chip.type="button";
        chip.setAttribute("aria-label",user.username+(ja?"への共有を解除":" — remove recipient"));
        chip.onclick=async()=>{
          chip.disabled=true;
          try {
            await onRemove?.(user);
            selected.delete(id);
            renderSelected();
            renderCandidates();
            status.textContent="";
          } catch {
            status.textContent=ja?"共有を解除できませんでした。":"Could not remove this recipient.";
            chip.disabled=false;
          }
        };
        chips.append(chip);
      }
    }
    if (loadSelected) {
      input.disabled=true;
      void loadSelected().then(users=>{
        for (const user of users) selected.set(String(user.id),user);
        renderSelected();
      }).catch(()=>{status.textContent=ja?"共有先を取得できませんでした。":"Could not load recipients.";})
      .finally(()=>{input.disabled=false;queue();});
    }
    function renderCandidates() {
        results.replaceChildren();
        const users=[...candidates].sort((a,b)=>Number(b.bookmarked)-Number(a.bookmarked)||a.username.localeCompare(b.username,lang));
        for(const user of users) {
          if(user.blocked || selected.has(String(user.id)))continue;
          const li=element("li"),button=element("button",user.username);
          button.type="button";
          button.onclick=async()=>{
            button.disabled=true;
            try {
              await onSelect(user);
              if(!saved)selected.clear();
              selected.set(String(user.id),user);
              renderSelected();
              input.value="";
              queue();
              status.textContent="";
            } catch {status.textContent=ja?"共有先を設定できませんでした。":"Could not set this recipient.";}
            finally{button.disabled=false;}
          };
          const star=element("button");
          star.type="button";
          star.className="alpha-recipient-bookmark";
          star.setAttribute("aria-pressed",String(!!user.bookmarked));
          star.setAttribute("aria-label",ja?`${user.username}をブックマーク`:`Bookmark ${user.username}`);
          const image=element("img");
          image.src=`../assets/displays/share_bookmark_${user.bookmarked?"filled":"outline"}.png`;
          image.alt="";
          star.append(image);
          star.onclick=async()=>{
            star.disabled=true;
            try {
              const response=await window.AuthToken.authFetch("/api/alpha-sharing/contact",{
                method:"POST",headers:{"Content-Type":"application/json"},
                body:JSON.stringify({peerId:String(user.id),kind:"bookmarked",enabled:!user.bookmarked})
              });
              if(!response.ok)throw Error();
              user.bookmarked=!user.bookmarked;
              const current=candidates.find(item=>String(item.id)===String(user.id));
              if(current)current.bookmarked=user.bookmarked;
              renderCandidates();
            } catch {
              status.textContent=ja?"ブックマークを保存できませんでした。":"Could not save the bookmark.";
              star.disabled=false;
            }
          };
          li.append(button,star);results.append(li);
        }
        status.textContent=results.children.length ? "" : (ja?"該当する共有先ユーザーはいません。":"No recipients found.");
    }
    async function search(version) {
      try {
        const response=await window.AuthToken.authFetch("/api/alpha-sharing/users?"+new URLSearchParams({mode:"pro",q:input.value.trim()}));
        if (!response.ok) throw Error();
        const {users}=await response.json();
        if(version!==sequence)return;
        candidates=users;
        renderCandidates();
      } catch {if(version===sequence)status.textContent=ja?"ユーザーを検索できませんでした。":"User search failed.";}
    }
    const queue=()=>{
      const version=++sequence;
      results.replaceChildren();
      clearTimeout(timer);
      timer=setTimeout(()=>void search(version),250);
    };
    input.addEventListener("input",queue);
    input.addEventListener("focus",queue);
    input.addEventListener("keydown",event=>{
      if(event.key==="Enter"&&!event.isComposing){event.preventDefault();clearTimeout(timer);results.replaceChildren();void search(++sequence);}
    });
    row.append(input,chips,status,results);
    row.loadCandidates=queue;
    if(!deferInitial&&!loadSelected)queue();
    return row;
  }
  function confirmSharing(summary, warnPublic) {
    const dialog=element("dialog");
    const warning="公開すると、この記録はStepByの利用者に表示されます。";
    if(typeof dialog.showModal!=="function")return Promise.resolve(window.confirm(warnPublic?summary+"\n\n"+warning:summary));
    dialog.className="alpha-sharing-confirm";
    dialog.setAttribute("aria-label","公開・共有の確認");
    const form=element("form");
    form.method="dialog";
    const actions=element("div");
    actions.className="alpha-sharing-actions";
    const cancel=element("button","キャンセル"),accept=element("button","決定");
    cancel.value="cancel";
    cancel.autofocus=true;
    accept.value="confirm";
    actions.append(cancel,accept);
    form.append(element("p",summary));
    if(warnPublic) {
      const notice=element("p",warning);
      notice.className="alpha-sharing-public-warning";
      form.append(notice);
    }
    form.append(actions);
    dialog.append(form);
    document.body.append(dialog);
    return new Promise(resolve=>{
      dialog.addEventListener("close",()=>{
        const confirmed=dialog.returnValue==="confirm";
        dialog.remove();
        resolve(confirmed);
      },{once:true});
      dialog.showModal();
    });
  }
  function sharingEditor(host,{isPublic,scope,canPublish,loadSelected,setPublication,changeGrant,headingIcon}) {
    const heading=element("div");
    heading.className="section-heading";
    const title=element("h2"),icon=element("span");
    title.className="section-label";
    icon.className="section-label-icon";
    icon.setAttribute("aria-hidden","true");
    if (headingIcon) {
      const image=element("img");
      image.src=headingIcon;
      image.alt="";
      icon.append(image);
    }
    title.append(icon,element("span","公開・共有"));
    heading.append(title);
    const fields=element("fieldset");
    fields.className="alpha-sharing-editor-fields section-card";
    const status=element("p");
    status.setAttribute("role","status");
    const {row,input}=publicationSwitch("StepBy内に公開");
    input.checked=isPublic;
    if(canPublish)fields.append(row);
    let committedPublic=isPublic;
    let committed=new Map(), draft=new Map();
    const actions=element("div");
    actions.className="alpha-sharing-actions";
    const save=element("button","決定");
    save.type="button";
    save.disabled=true;
    const picker=recipientSearch({
      saved:true,
      loadSelected:async()=>{
        const users=await loadSelected();
        committed=new Map(users.map(user=>[String(user.id),user]));
        draft=new Map(committed);
        save.disabled=false;
        return users;
      },
      onSelect:user=>{draft.set(String(user.id),user);status.textContent="";},
      onRemove:user=>{draft.delete(String(user.id));status.textContent="";}
    });
    actions.append(save);
    fields.append(picker,status,actions);
    host.append(heading,fields);
    save.onclick=async()=>{
      fields.disabled=true;
      const nextPublic=input.checked;
      const visibleScope=canPublish?(nextPublic?"StepBy内に公開":"非公開"):scope;
      const users=[...draft.values()].map(user=>user.username).join("、")||"なし";
      try {
        if(!await confirmSharing(`公開範囲：${visibleScope}\n共有するユーザ：${users}\n\nでよろしいですか？`,canPublish&&nextPublic))return;
        if(canPublish&&nextPublic!==committedPublic) {
          await setPublication(nextPublic);
          committedPublic=nextPublic;
        }
        for(const [id] of committed) {
          if(draft.has(id))continue;
          await changeGrant(id,true);
          committed.delete(id);
        }
        for(const [id,user] of draft) {
          if(committed.has(id))continue;
          await changeGrant(id,false);
          committed.set(id,user);
        }
        status.textContent="公開・共有設定を保存しました。";
      } catch(error) {
        status.textContent=error.message || "一部またはすべての変更を保存できませんでした。もう一度お試しください。";
      } finally {fields.disabled=false;}
    };
  }
  const sharedFromText = name => ({
    en:`This information was shared by ${name}.`,
    hi:`यह जानकारी ${name} ने साझा की है।`,
  })[lang] || `これは${name}さんから共有された情報です。`;
  window.StepBySharingControls={publicationSwitch,recipientSearch,sharingEditor,sharedFromText};
})();
