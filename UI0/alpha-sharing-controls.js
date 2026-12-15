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
  function publicationSwitch(text,{heading=false}={}) {
    const row = element("div");
    row.className = "alpha-publication-switch-row";
    const caption = element(heading?"h2":"span",heading?undefined:text);
    if(heading){
      row.classList.add("alpha-publication-heading-row");
      caption.className="alpha-publication-inline-heading";
      const icon=element("img");
      icon.src="../assets/displays/publication_lock_green.png";
      icon.alt="";
      caption.append(icon,element("span",text));
    }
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
    dialog.setAttribute("aria-label","公開設定の確認");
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
  function shareButton(onClick) {
    const button=element("button");
    button.type="button";
    button.className="alpha-share-button";
    button.setAttribute("aria-haspopup","dialog");
    const icon=element("img");
    icon.src="../assets/buttons/share_white.png";
    icon.alt="";
    button.append(icon,element("span",ja?"共有":"Share"));
    button.onclick=onClick;
    return button;
  }
  function openRecipients({selected=[],multiple=false,loadSelected,onApply}) {
    const dialog=element("dialog");
    dialog.className="alpha-sharing-confirm alpha-recipient-dialog";
    dialog.setAttribute("aria-label",ja?"共有先ユーザーを選ぶ":"Choose recipients");
    const trigger=document.activeElement;
    const heading=element("h2",ja?"共有先ユーザーを選ぶ":"Choose recipients");
    const status=element("p");
    status.setAttribute("role","status");
    const actions=element("div");
    actions.className="alpha-sharing-actions";
    const cancel=element("button",ja?"キャンセル":"Cancel"),save=element("button",ja?"決定":"Confirm");
    cancel.type=save.type="button";
    cancel.value="cancel";
    save.disabled=Boolean(loadSelected);
    let draft=new Map(selected.map(user=>[String(user.id),user]));
    const picker=recipientSearch({
      saved:multiple,
      loadSelected:async()=>{
        if(loadSelected){
          const users=await loadSelected();
          draft=new Map(users.map(user=>[String(user.id),user]));
        }
        save.disabled=false;
        return [...draft.values()];
      },
      onSelect:user=>{
        if(!multiple)draft.clear();
        draft.set(String(user.id),user);
        status.textContent="";
      },
      onRemove:user=>{draft.delete(String(user.id));status.textContent="";}
    });
    actions.append(cancel,save);
    dialog.append(heading,picker,status,actions);
    document.body.append(dialog);
    const remove=()=>{dialog.remove();trigger?.focus?.();};
    const close=()=>typeof dialog.close==="function"?dialog.close():remove();
    cancel.onclick=close;
    dialog.addEventListener("close",remove,{once:true});
    dialog.addEventListener("cancel",event=>{if(cancel.disabled)event.preventDefault();});
    save.onclick=async()=>{
      save.disabled=cancel.disabled=true;
      picker.inert=true;
      try {
        await onApply([...draft.values()]);
        close();
      } catch(error) {
        status.textContent=error?.message||(ja?"共有設定を保存できませんでした。":"Could not save sharing settings.");
      } finally {picker.inert=false;save.disabled=cancel.disabled=false;}
    };
    if(typeof dialog.showModal==="function")dialog.showModal();
    else {dialog.classList.add("alpha-recipient-dialog-fallback");dialog.setAttribute("open","");}
    return dialog;
  }
  const recipientUnavailableMessage=ja?"選んだユーザーには共有できませんでした。共有先を変更してください。"
    :lang==="hi"?"चुने गए उपयोगकर्ता से साझा नहीं कर सके। कृपया कोई और उपयोगकर्ता चुनें।"
    :"Could not share with the selected user. Please choose a different recipient.";
  async function readGrantResult(response,remove) {
    const data=await response.json().catch(()=>null);
    if(!remove&&((response.ok&&data?.shared===false)||(!response.ok&&data?.error==="peer_not_found"))){
      throw Error(recipientUnavailableMessage);
    }
    if(!response.ok||(!remove&&data?.shared!==true))throw Error();
  }
  function sharingEditor(host,{isPublic,canPublish,loadSelected,setPublication,changeGrant,publicationActions,inlinePublicationTitle}) {
    const status=element("p");
    status.setAttribute("role","status");
    if(canPublish) {
      const heading=element("div");
      heading.className="section-heading";
      const title=element("h2"),icon=element("span");
      title.className="section-label";
      icon.className="section-label-icon";
      icon.setAttribute("aria-hidden","true");
      const image=element("img");
      image.src="../assets/displays/publication_lock_green.png";
      image.alt="";
      image.width=image.height=20;
      icon.append(image);
      title.append(icon,element("span","公開設定"));
      heading.append(title);
      const fields=element("fieldset");
      fields.className=publicationActions?"alpha-sharing-editor-fields":"alpha-sharing-editor-fields section-card";
      const {row,input}=publicationSwitch(inlinePublicationTitle||"StepBy内に公開",{heading:Boolean(inlinePublicationTitle)});
      input.checked=isPublic;
      const actions=element("div");
      actions.className="alpha-sharing-actions";
      const save=element("button","決定");
      save.type="button";
      save.disabled=true;
      let committedPublic=isPublic;
      input.onchange=()=>{save.disabled=input.checked===committedPublic;status.textContent="";};
      fields.append(row,status);
      if(publicationActions){
        save.classList.add("alpha-publication-apply");
        const check=element("img");
        check.src="../assets/buttons/path_check_white.png";
        check.alt="";
        save.replaceChildren(check,element("span","決定"));
        publicationActions.prepend(save);
      } else {
        actions.append(save);
        fields.append(actions);
      }
      if(!inlinePublicationTitle)host.append(heading);
      host.append(fields);
      save.onclick=async()=>{
        fields.disabled=true;
        save.disabled=true;
        const nextPublic=input.checked;
        try {
          if(!await confirmSharing(`公開範囲：${nextPublic?"StepBy内に公開":"非公開"}でよろしいですか？`,nextPublic))return;
          await setPublication(nextPublic);
          committedPublic=nextPublic;
          status.textContent="公開設定を保存しました。";
        } catch(error) {status.textContent=error?.message||"公開設定を保存できませんでした。";}
        finally {fields.disabled=false;save.disabled=input.checked===committedPublic;}
      };
    }
    const button=shareButton(()=>{
      let committed=new Map();
      openRecipients({multiple:true,loadSelected:async()=>{
        const users=await loadSelected();
        committed=new Map(users.map(user=>[String(user.id),user]));
        return users;
      },onApply:async users=>{
        const draft=new Map(users.map(user=>[String(user.id),user]));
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
      }});
    });
    return {shareButton:button};
  }
  function openShareRoster(load,onBlockChange) {
    const trigger=document.activeElement;
    const dialog=element("dialog");
    dialog.className="alpha-sharing-confirm alpha-recipient-dialog alpha-share-roster";
    dialog.setAttribute("aria-label",ja?"共有情報":"Sharing details");
    const heading=element("h2",ja?"共有情報":"Sharing details");
    const content=element("div",ja?"読み込み中…":"Loading…");
    content.setAttribute("aria-live","polite");
    const header=element("div");
    header.className="alpha-share-roster-heading";
    const close=element("button","×");
    close.setAttribute("aria-label",ja?"閉じる":"Close");
    close.type="button";
    const remove=()=>{dialog.remove();trigger?.focus?.();};
    close.onclick=()=>typeof dialog.close==="function"?dialog.close():remove();
    dialog.addEventListener("close",remove,{once:true});
    header.append(heading,close);
    dialog.append(header,content);
    document.body.append(dialog);
    if(typeof dialog.showModal==="function")dialog.showModal();
    else {dialog.classList.add("alpha-recipient-dialog-fallback");dialog.setAttribute("open","");}
    Promise.resolve().then(load).then(({owner,users,ownerBlocked})=>{
      const ownerRow=element("div");
      ownerRow.className="alpha-share-roster-owner";
      const name=owner?.username||(ja?"不明":"Unknown");
      ownerRow.append(element("span",(ja?"オーナー：":"Owner: ")+name));
      const state=element("p");
      state.setAttribute("role","status");
      const peerId=String(owner?.id);
      if(/^[1-9]\d{0,17}$/.test(peerId)){
        const block=element("button");
        block.type="button";
        block.className="alpha-share-roster-block";
        const label=ja?`${name}さんをブロック`:`Block ${name}`;
        block.setAttribute("aria-label",label);
        block.title=label;
        const icon=element("img");
        icon.src="../assets/buttons/block_sender.png";
        icon.alt="";
        block.append(icon);
        const undo=element("button",ja?"ブロックを元に戻す":"Unblock");
        undo.type="button";
        undo.className="alpha-share-roster-unblock";
        let blocked=ownerBlocked===true;
        const render=()=>{
          block.hidden=blocked;undo.hidden=!blocked;
          state.textContent=blocked?(ja?"このユーザーはすでにブロックされています。":"You already blocked this user."):"";
        };
        const update=async enabled=>{
          block.disabled=undo.disabled=true;
          try{
            const response=await window.AuthToken.authFetch("/api/alpha-sharing/contact",{
              method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({kind:"blocked",peerId,enabled})
            });
            if(!response.ok)throw Error();
            blocked=enabled;
            render();
            onBlockChange?.(enabled);
          }catch{
            state.textContent=ja?(blocked?"このユーザーはブロック中です。解除できませんでした。":"ブロックできませんでした。")
              :"Could not update the block.";
          }finally{block.disabled=undo.disabled=false;}
        };
        block.onclick=()=>{
          const question=ja?`${label}します。よろしいですか？\nこれまでに共有された情報は引き続き表示されます。`
            :`${label}? Previously shared information will remain visible.`;
          if(window.confirm(question))return update(true);
        };
        undo.onclick=()=>update(false);
        ownerRow.append(block,undo);
        render();
      }
      const caption=element("strong",ja?"共有先":"Shared with");
      const list=element("ul");
      for(const user of users||[])list.append(element("li",user.username));
      content.replaceChildren(ownerRow,state,caption,users?.length?list:element("p",ja?"共有先はありません。":"No recipients."));
    }).catch(()=>{content.textContent=ja?"共有情報を取得できませんでした。":"Could not load sharing details.";});
  }
  const sharedFromText = name => ({
    en:`This information was shared by ${name}.`,
    hi:`यह जानकारी ${name} ने साझा की है।`,
  })[lang] || `これは${name}さんから共有された情報です。`;
  window.StepBySharingControls={publicationSwitch,recipientSearch,sharingEditor,sharedFromText,shareButton,openRecipients,openShareRoster,recipientUnavailableMessage,readGrantResult};
})();
