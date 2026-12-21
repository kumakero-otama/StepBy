// 利用者へ知らせる更新内容は、新しいものを先頭へ追加する。
// 各項目のidは閲覧記録の識別子になるため、公開後は変更・再利用しない。
(function initializeStepByChangelog(globalScope) {
  const entries = [
    { version: "1.30.16", date: "2026-12-12", items: [{ id: "1.30.16.feature-names", text: {
      ja: "点字ブロックを記録する機能を「道情報共有機能」、場所を選んで投稿する機能を「地点情報共有機能」に改称しました。使い方は変わりません。",
      en: "Renamed the two features to Path Information Sharing and Location Information Sharing. How they work is unchanged."
    }}], labels: { ja: { title: "新バージョン v1.30.16", close: "閉じる" }, en: { title: "New version v1.30.16", close: "Close" } } },
    { version: "1.30.15", date: "2026-12-12", items: [{ id: "1.30.15.road-info-save", text: {
      ja: "写真付きの地点情報が保存できない問題を修正しました。未送信の投稿は、地図のメニューから確認・再送できます。",
      en: "Fixed saving road information with photos. Check and retry unsent posts from the map menu.",
      hi: "फ़ोटो के साथ सड़क जानकारी सहेजने की समस्या सुधारी गई। मानचित्र मेनू से लंबित पोस्ट जाँचें और दोबारा भेजें।"
    }}], labels: { ja: { title: "新バージョン v1.30.15", close: "閉じる" }, en: { title: "New version v1.30.15", close: "Close" }, hi: { title: "नया संस्करण v1.30.15", close: "बंद करें" } } },
    { version: "1.30.14", date: "2026-11-22", items: [{ id: "1.30.14.save-retry-public-tags", text: {
      ja: "混雑時の保存再試行はサーバーの待機時間に従うよう改善し、一時停止後の保存、通常モードの公開点字ブロック表示、長い通知の折り返しを修正しました。",
      en: "Saving now respects server retry delays. Saving after pauses, public tactile tags in normal mode and wrapping of long notifications were fixed.",
      hi: "सहेजने के पुनः प्रयास अब सर्वर के प्रतीक्षा समय का पालन करते हैं। सामान्य मोड में सार्वजनिक स्पर्शनीय टैग और लंबे संदेशों का प्रदर्शन सुधारा गया है।"
    }}], labels: { ja: {title: "新バージョン v1.30.14", close: "閉じる"}, en: {title: "New version v1.30.14", close: "Close"}, hi: {title: "नया संस्करण v1.30.14", close: "बंद करें"} } },
    { version: "1.30.13", date: "2026-11-22", items: [{ id: "1.30.13.tag-save-recovery", text: {
      ja: "追加情報の保存エラーで停止していた本人の記録を、保存済みデータを保ったまま自動的に再試行します。",
      en: "Your recordings stopped by a tag-save permission error now retry automatically while keeping saved data.",
      hi: "टैग सहेजने की अनुमति संबंधी त्रुटि से रुकी आपकी रिकॉर्डिंग सहेजा गया डेटा रखते हुए फिर प्रयास करती हैं।"
    }}], labels: { ja: {title: "新バージョン v1.30.13", close: "閉じる"}, en: {title: "New version v1.30.13", close: "Close"}, hi: {title: "नया संस्करण v1.30.13", close: "बंद करें"} } },
    { version: "1.30.12", date: "2026-11-22", items: [{ id: "1.30.12.zero-length-display", text: {
      ja: "長さ0の点字ブロック記録も、通常の緑線と同じ太さの緑の点で表示するよう統一しました。",
      en: "Zero-length tactile recordings now use green dots matching the normal line width.",
      hi: "शून्य लंबाई की रिकॉर्डिंग अब सामान्य रेखा की चौड़ाई वाले हरे बिंदु से दिखाई जाती है。"
    }}], labels: { ja: {title: "新バージョン v1.30.12", close: "閉じる"}, en: {title: "New version v1.30.12", close: "Close"}, hi: {title: "नया संस्करण v1.30.12", close: "बंद करें"} } },
    { version: "1.30.11", date: "2026-11-11", items: [{ id: "1.30.11.ios-startup", text: {
      ja: "設定・認証の待機中に現在地取得や操作が止まる問題と、オフラインで別の画面が表示される問題を修正しました。",
      en: "Decoupled location and map controls from startup API waits and fixed incorrect offline page fallback.",
      hi: "स्थान और मानचित्र नियंत्रण के आरंभ तथा ऑफ़लाइन पृष्ठ की समस्या सुधारी गई।"
    }}], labels: { ja: {title: "新バージョン v1.30.11", close: "閉じる"}, en: {title: "New version v1.30.11", close: "Close"}, hi: {title: "नया संस्करण v1.30.11", close: "बंद करें"} } },
    { version: "1.30.10", date: "2026-11-08",
      items: [{ id: "1.30.10.stationary-save-status", text: {
        ja: "静止したままでも点の記録を保存できるようにし、保存済みなのに通信不良と表示される問題を修正しました。",
        en: "Added stationary point recordings and corrected misleading connection-error messages after saving.",
        hi: "स्थिर स्थान की रिकॉर्डिंग और सहेजने की स्थिति के संदेश सुधारे गए।"
      }}], labels: {
        ja: { title: "新バージョン v1.30.10", close: "閉じる" },
        en: { title: "New version v1.30.10", close: "Close" },
        hi: { title: "नया संस्करण v1.30.10", close: "बंद करें" }
      } },
    {
      version: "1.30.9", date: "2026-11-08",
      items: [{ id: "1.30.9.api-unblock", text: {
        ja: "プロフィール保存・地点情報のタグ取得や投稿が止まる問題と、現在地・広域の点字ブロック表示を修正しました。",
        en: "Fixed stalled profile saves, road-information tags and submissions, and location and wider-area tactile paving display.",
        hi: "प्रोफ़ाइल保存、सड़क जानकारी और स्थान प्रदर्शन की समस्याएँ सुधारी गईं।"
      } }],
      labels: {
        ja: { title: "新バージョン v1.30.9", close: "閉じる" },
        en: { title: "New version v1.30.9", close: "Close" },
        hi: { title: "नया संस्करण v1.30.9", close: "बंद करें" }
      }
    },
    {
      version: "1.30.8",
      date: "2026-11-06",
      items: [
        {
          id: "1.30.8.mac-desktop-matching-only",
          text: {
            ja: "MacのChrome・Safariで、記録終了時の経路を道路上へ安定してマップマッチングできるよう改善しました。",
            en: "Improved route matching at the end of a recording on Chrome and Safari for Mac.",
            hi: "Mac के Chrome और Safari में रिकॉर्डिंग समाप्त होने पर मार्ग मिलान को अधिक स्थिर बनाया गया है।",
          },
        },
      ],
      labels: {
        ja: { title: "新バージョン v1.30.8", close: "閉じる" },
        en: { title: "New version v1.30.8", close: "Close" },
        hi: { title: "नया संस्करण v1.30.8", close: "बंद करें" },
      },
    },
    {
      version: "1.30.7",
      date: "2026-11-01",
      items: [
        {
          id: "1.30.7.general-record-visibility",
          text: {
            ja: "一般モードで保存した点字ブロック記録が地図に表示されない問題を修正しました。",
            en: "Fixed an issue where tactile-paving recordings saved in general mode did not appear on the map.",
            hi: "सामान्य मोड में सहेजे गए टैक्टाइल पेविंग रिकॉर्ड मानचित्र पर दिखाई न देने की समस्या ठीक की गई है।",
          },
        },
      ],
      labels: {
        ja: { title: "新バージョン v1.30.7", close: "閉じる" },
        en: { title: "New version v1.30.7", close: "Close" },
        hi: { title: "नया संस्करण v1.30.7", close: "बंद करें" },
      },
    },
    {
      version: "1.30.6",
      date: "2026-10-31",
      items: [
        {
          id: "1.30.6.overpass-primary",
          text: {
            ja: "OSM点字ブロック情報の取得先を改善し、地図情報をより安定して読み込めるようにしました。",
            en: "Improved the OSM tactile-paving data source so map information loads more reliably.",
            hi: "OSM टैक्टाइल पेविंग डेटा स्रोत में सुधार किया गया है, जिससे मानचित्र जानकारी अधिक स्थिरता से लोड होती है।",
          },
        },
      ],
      labels: {
        ja: { title: "新バージョン v1.30.6", close: "閉じる" },
        en: { title: "New version v1.30.6", close: "Close" },
        hi: { title: "नया संस्करण v1.30.6", close: "बंद करें" },
      },
    },
    {
      version: "1.30.5",
      date: "2026-10-27",
      items: [
        {
          id: "1.30.5.gps-recovery",
          text: {
            ja: "アプリを開いたままでも現在地追跡が止まった際に自動復旧し、赤い現在地ピンが移動へ追従し続けるよう改善しました。",
            en: "Location tracking now recovers automatically if it stalls while the app remains open, keeping the red location pin moving with you.",
            hi: "ऐप खुला रहने पर स्थान ट्रैकिंग रुकने की स्थिति में अब यह अपने-आप फिर शुरू होती है और लाल स्थान पिन आपके साथ चलता रहता है।",
          },
        },
        {
          id: "1.30.5.record-confirmation-speed",
          text: {
            ja: "記録終了後は取得済みの道路情報を優先し、確認画面をより早く表示するよう改善しました。",
            en: "The confirmation screen now opens faster after recording by prioritizing already downloaded road data.",
            hi: "रिकॉर्डिंग समाप्त होने के बाद पहले से डाउनलोड सड़क डेटा को प्राथमिकता देकर पुष्टि स्क्रीन अब तेज़ी से खुलती है।",
          },
        },
        {
          id: "1.30.5.osm-local-cache-refresh",
          text: {
            ja: "岡山市内のOSM点字ブロック情報を繰り返し再取得していた問題を修正し、保存済み情報を安定して表示するよう改善しました。",
            en: "Fixed repeated reloading of cached OSM tactile-paving data in Okayama City so saved information now displays reliably.",
            hi: "ओकायामा शहर में कैश किए गए OSM टैक्टाइल पेविंग डेटा को बार-बार लोड करने की समस्या ठीक की गई है, जिससे सहेजी गई जानकारी अब स्थिर रूप से दिखाई देती है।",
          },
        },
      ],
      labels: {
        ja: { title: "新バージョン v1.30.5", close: "閉じる" },
        en: { title: "New version v1.30.5", close: "Close" },
        hi: { title: "नया संस्करण v1.30.5", close: "बंद करें" },
      },
    },
    {
      version: "1.30.4",
      date: "2026-10-25",
      items: [
        {
          id: "1.30.4.osm-cold-load",
          text: {
            ja: "OSM点字ブロック情報の初回取得が地図操作を待たせないようにし、同じ範囲の重複通信を減らしました。",
            en: "Initial OSM tactile-paving retrieval no longer delays map use, and duplicate requests for the same area have been reduced.",
            hi: "OSM टैक्टाइल पेविंग की पहली प्राप्ति अब नक्शे के उपयोग को नहीं रोकती और एक ही क्षेत्र के दोहराए गए अनुरोध कम किए गए हैं।",
          },
        },
      ],
      labels: {
        ja: { title: "新バージョン v1.30.4", close: "閉じる" },
        en: { title: "New version v1.30.4", close: "Close" },
        hi: { title: "नया संस्करण v1.30.4", close: "बंद करें" },
      },
    },
    {
      version: "1.30.3",
      date: "2026-10-25",
      items: [
        {
          id: "1.30.3.osm-tile-cache",
          text: {
            ja: "OSMの点字ブロック情報を地図の表示範囲ごとに保存し、取得済みの地域をすばやく表示できるよう改善しました。",
            en: "OSM tactile-paving information is now cached by visible map area so previously fetched regions appear faster.",
            hi: "OSM टैक्टाइल पेविंग जानकारी अब दिखाई देने वाले नक्शा क्षेत्र के अनुसार कैश होती है, जिससे पहले प्राप्त क्षेत्र तेज़ी से दिखते हैं।",
          },
        },
      ],
      labels: {
        ja: { title: "新バージョン v1.30.3", close: "閉じる" },
        en: { title: "New version v1.30.3", close: "Close" },
        hi: { title: "नया संस्करण v1.30.3", close: "बंद करें" },
      },
    },
    {
      version: "1.30.2",
      date: "2026-10-24",
      items: [
        {
          id: "1.30.2.osm-display-speed",
          text: {
            ja: "OSMの点字ブロック情報を、取得済みの地域ではすぐに表示し、バックグラウンドで更新するよう高速化しました。",
            en: "Previously fetched OSM tactile-paving information now appears immediately and refreshes in the background.",
            hi: "पहले प्राप्त OSM टैक्टाइल पेविंग जानकारी अब तुरंत दिखाई जाती है और पृष्ठभूमि में अपडेट होती है।",
          },
        },
      ],
      labels: {
        ja: { title: "新バージョン v1.30.2", close: "閉じる" },
        en: { title: "New version v1.30.2", close: "Close" },
        hi: { title: "नया संस्करण v1.30.2", close: "बंद करें" },
      },
    },
    {
      version: "1.30.1",
      date: "2026-10-24",
      items: [
        {
          id: "1.30.1.fitted-location-only",
          text: {
            ja: "現在地表示を、道路上に補正された赤いピンだけに統一しました。",
            en: "The map now shows only the road-matched red pin for your current location.",
            hi: "वर्तमान स्थान के लिए अब केवल सड़क से मिलाया गया लाल पिन दिखाया जाता है।",
          },
        },
      ],
      labels: {
        ja: { title: "新バージョン v1.30.1", close: "閉じる" },
        en: { title: "New version v1.30.1", close: "Close" },
        hi: { title: "नया संस्करण v1.30.1", close: "बंद करें" },
      },
    },
    {
      version: "1.30.0",
      date: "2026-10-24",
      items: [
        {
          id: "1.30.0.live-location",
          text: {
            ja: "現在地の黄緑の点と、道路上に補正された赤いピンが安定して更新されるよう改善しました。",
            en: "The live green location dot and the road-matched red pin now update more reliably.",
            hi: "लाइव हरा स्थान बिंदु और सड़क से मिलाया गया लाल पिन अब अधिक स्थिरता से अपडेट होते हैं।",
          },
        },
        {
          id: "1.30.0.record-preservation",
          text: {
            ja: "道路上の経路を確定できない場合も、歩行記録を失わず保存できるよう改善しました。",
            en: "Walking records are now preserved even when a road-aligned route cannot be confirmed immediately.",
            hi: "सड़क से जुड़ा मार्ग तुरंत तय न हो पाने पर भी चलने का रिकॉर्ड अब सुरक्षित रहता है।",
          },
        },
        {
          id: "1.30.0.osm-progressive-load",
          text: {
            ja: "OSMの点字ブロック情報を、地図を操作しながら中心付近から順次表示するよう高速化しました。",
            en: "OSM tactile-paving information now loads progressively from the map center without blocking map use.",
            hi: "OSM टैक्टाइल पेविंग जानकारी अब नक्शे के केंद्र से क्रमशः लोड होती है और नक्शे का उपयोग नहीं रोकती।",
          },
        },
      ],
      labels: {
        ja: { title: "新バージョン v1.30.0", close: "閉じる" },
        en: { title: "New version v1.30.0", close: "Close" },
        hi: { title: "नया संस्करण v1.30.0", close: "बंद करें" },
      },
    },
    {
      version: "1.29.1",
      date: "2026-10-04",
      items: [
        {
          id: "1.29.1.changelog-popup",
          text: {
            ja: "アプリ更新後の初回起動時に、更新内容を確認できるようになりました。",
            en: "The latest changes are now shown the first time you open an updated version of the app.",
            hi: "ऐप अपडेट होने के बाद पहली बार खोलने पर अब नवीनतम बदलाव दिखाई देंगे।",
          },
        },
        {
          id: "1.29.1.help-form",
          text: {
            ja: "ヘルプページのフォーム一覧を整備し、「StepByご意見・ご質問フォーム」として分かりやすくしました。",
            en: "The forms section on the Help page now clearly lists the StepBy Feedback and Questions Form.",
            hi: "सहायता पेज की फ़ॉर्म सूची में अब StepBy सुझाव और प्रश्न फ़ॉर्म स्पष्ट रूप से दिखाया गया है।",
          },
        },
        {
          id: "1.29.1.pro-faq",
          text: {
            ja: "FAQにPROモードの切り替え方法を追加しました。",
            en: "The FAQ now explains how to switch PRO mode.",
            hi: "FAQ में PRO मोड बदलने का तरीका जोड़ा गया है।",
          },
        },
      ],
      labels: {
        ja: { title: "新バージョン v1.29.1", close: "閉じる" },
        en: { title: "New version v1.29.1", close: "Close" },
        hi: { title: "नया संस्करण v1.29.1", close: "बंद करें" },
      },
    },
  ];
  if (globalScope.APP_CONFIG?.ENVIRONMENT === "alpha") entries.unshift({
    version:"1.30.17-alpha",date:"2026-12-13",items:[{id:"1.30.17-alpha.sharing",text:{
      ja:"α版に、記録の公開設定、ブックマークした相手との個別共有、PROモードでの経路の整理を追加しました。α版からOSMへの書き込みは行いません。",
      en:"The alpha adds publication settings, sharing with bookmarked users, and private route organization in PRO mode. It cannot edit OSM."
    }},{id:"1.30.17-alpha.map-loading",text:{
      ja:"α版の赤い現在地ピンを修正し、地点や軌跡が一時的な接続不良で取得できなかったときは自動で一度再取得します。",
      en:"Fixed the alpha's red location pin and added one automatic retry for temporary map data connection errors."
    }},{id:"1.30.17-alpha.location-fallback",text:{
      ja:"α版で高精度の現在地を取得できない場合は別の測位方法を試し、取得できなければ画面に理由を表示します。",
      en:"The alpha now tries a fallback when high-accuracy location is unavailable, and shows a message if location cannot be obtained."
    }},{id:"1.30.17-alpha.osm-refresh",text:{
      ja:"OSMの点字ブロックを更新できないときも取得済みの青線を残し、取得待ちの区画は自動で再確認します。",
      en:"Previously loaded OSM lines stay visible during refresh failures, and pending tiles are checked again automatically."
    }},{id:"1.30.17-alpha.pro-controls",text:{
      ja:"経路情報と共有先を管理するメニューは、PROモードでのみ表示するようにしました。",
      en:"Route and sharing-contact menus are now shown only in PRO mode."
    }},{id:"1.30.17-alpha.trace-tags",text:{
      ja:"PROモードの道情報共有機能のタグを記録中から読み込み、失敗しても記録を取り消さずに再取得できるようにしました。",
      en:"PRO path tags load during recording and can be retried without cancelling the recording."
    }},{id:"1.30.17-alpha.pro-visibility",text:{
      ja:"公開範囲を選べるのはPROモードだけになりました。通常モードで新しく投稿する地点情報はStepBy内で公開されます。",
      en:"Visibility choices are now available only in PRO mode. New place reports in standard mode are published within StepBy."
    }},{id:"1.30.17-alpha.add-private-and-shared",text:{
      ja:"PROモードの地図でスイッチをオンにすると、公開情報を残したまま、自分の非公開情報と受け取った共有情報も表示します。",
      en:"The PRO map switch now adds your private records and records shared with you without hiding public information."
    }},{id:"1.30.17-alpha.place-labels",text:{
      ja:"設定・投稿・詳細画面や通知に残っていた地点情報の旧称を「地点情報」に統一しました。",
      en:"Place information is now named consistently across settings, posting, details, and notifications."
    }},{id:"1.30.17-alpha.map-switch-style",text:{
      ja:"「非公開にしている地図情報を表示」の右側に、ON／OFFが読めるトグルスイッチを配置しました。",
      en:"The private map information control now uses a clearly labeled ON/OFF switch."
    }},{id:"1.30.17-alpha.place-recipient-search",text:{
      ja:"地点情報の投稿画面で、ブックマーク済みのユーザーを共有先に選ぶほか、名前で検索して直接選べるようにしました。",
      en:"When posting a place, select a bookmarked recipient or search for a user by name."
    }},{id:"1.30.17-alpha.map-switch-side-labels",text:{
      ja:"地図の切り替えスイッチを設定画面とそろえ、左にOFF・右にONを常に表示します。",
      en:"The map switch now matches Settings, with OFF on the left and ON on the right."
    }},{id:"1.30.17-alpha.public-record-notice",text:{
      ja:"PROモードで公開を選んだ道情報・地点情報は、保存や投稿の前に赤字で公開されることを表示します。",
      en:"In PRO mode, a red notice appears before saving or posting a record that will be public in StepBy."
    }},{id:"1.30.17-alpha.publication-settings-location",text:{
      ja:"PROモードの既定の公開範囲を「設定 → 地図の公開範囲」に移し、OFF／ONのトグルで切り替えられるようにしました。",
      en:"Default visibility for PRO users moved to Settings under Map publication settings, with OFF/ON switches."
    }},{id:"1.30.17-alpha.publication-settings-autosave",text:{
      ja:"「地図の公開範囲」の見た目をほかの設定とそろえ、切り替えと同時に保存するようにしました。",
      en:"Map publication settings now match the other sections and save when a switch is changed."
    }},{id:"1.30.17-alpha.publication-settings-accent",text:{
      ja:"フルモード専用の「地図の公開範囲」を設定の一番上に移し、薄い赤で区別しました。",
      en:"Map publication settings now appear first and use a light red accent."
    }},{id:"1.30.17-alpha.point-sharing-detail",text:{
      ja:"共有先管理を地点情報の詳細に移動し、公開をスイッチで切り替えられるようにしました。本文や画像がない設定変更は投稿一覧に表示しません。",
      en:"Sharing management moved to place details, with a visibility switch. Changes without text or images no longer appear as posts."
    }},{id:"1.30.17-alpha.path-public-label",text:{
      ja:"道情報の詳細カードで、公開状態を「StepByで公開中」と表示するようにしました。",
      en:"Public path records are now labeled Public on StepBy."
    }},{id:"1.30.17-alpha.point-recipients",text:{
      ja:"地点情報の詳細で共有先を名前から選び、現在共有している人を一覧で確認・解除できるようにしました。",
      en:"Search for sharing recipients and review or remove existing recipients from place details."
    }},{id:"1.30.17-alpha.path-sharing-card",text:{
      ja:"自分の道情報の詳細カードで、フルモードなら公開範囲の変更と共有先の追加・解除ができます。",
      en:"In full mode, your path detail card can change visibility and add or remove recipients."
    }},{id:"1.30.17-alpha.common-sharing-ui",text:{
      ja:"道情報・地点情報の記録時と詳細画面で、共通の公開スイッチと名前検索を使えるようにしました。",
      en:"Path and place forms and detail views now use the same visibility switch and recipient search."
    }},{id:"1.30.17-alpha.recipient-chips",text:{
      ja:"共有先の選択をタグと同じ形式に整理し、選んだ名前の「×」から外せるようにしました。",
      en:"Sharing recipients now use tag-style selection, with an × to remove a selected name."
    }},{id:"1.30.17-alpha.sharing-confirmation",text:{
      ja:"道情報と地点情報の詳細に「公開・共有」セクションを設け、公開範囲と共有先を確認してから保存するようにしました。",
      en:"Path and place details now confirm visibility and sharing recipients before applying changes."
    }},{id:"1.30.17-alpha.shared-from-notice",text:{
      ja:"共有された道情報・地点情報を開くと、詳細の一番上に共有元の名前を表示します。",
      en:"Shared path and place details now show who shared the record."
    }},{id:"1.30.17-alpha.place-sharing-layout",text:{
      ja:"地点情報の投稿・詳細画面で「公開・共有」を独立したカードにそろえ、詳細画面では確認してから保存します。",
      en:"Place posting and detail views use matching sharing sections, with confirmation before saving detail edits."
    }},{id:"1.30.17-alpha.new-share-notice",text:{
      ja:"道情報・地点情報が共有されたときは、次にマップを開くと共有元の名前を通知します。",
      en:"Newly shared path and place records show a notification when you next open the map."
    }},{id:"1.30.17-alpha.draft-sharing-layout",text:{
      ja:"道情報と地点情報の記録時に、詳細と同じ公開・共有欄を使い、記録の保存・投稿と一緒に確定するようにそろえました。",
      en:"New path and place records use the same sharing controls, applied when the record is saved or posted."
    }},{id:"1.30.17-alpha.place-posting-switch-style",text:{
      ja:"地点情報の投稿画面でも、詳細画面と同じOFF／ONの公開スイッチが表示されるようにしました。",
      en:"The place posting form now displays the same OFF/ON switch as place details."
    }},{id:"1.30.17-alpha.path-posting-switch-visible",text:{
      ja:"道情報の保存確認で、共有先の上に公開スイッチを表示します。点字ブロック以外の記録はOFF固定です。",
      en:"The path confirmation shows a visibility switch above recipients. Non-tactile records remain private."
    }},{id:"1.30.17-alpha.recipient-user-label",text:{
      ja:"公開・共有欄の入力欄を「共有先ユーザーを選ぶ」に統一しました。",
      en:"Sharing fields now make it clear that you are choosing a user."
    }},{id:"1.30.17-alpha.publication-sharing-icons",text:{
      ja:"「地図の公開範囲」と地点情報の「公開・共有」にアイコンを追加しました。",
      en:"Added icons to map publication settings and the place sharing sections."
    }},{id:"1.30.17-alpha.bookmark-recipient-candidates",text:{
      ja:"共有欄にフルモードのユーザー候補を最初から表示し、星でブックマークした人を上に並べます。設定の見出しを「地図情報の公開範囲」に変更しました。",
      en:"Sharing lists eligible users by default and places starred users first. Map visibility settings were renamed."
    }},{id:"1.30.17-alpha.route-creation-page",text:{
      ja:"上部バーに「経路情報作成」を追加しました。地図で道情報や地点情報を選ぶと、経路を自動保存し、選んだ相手にだけ共有できます。",
      en:"Create routes from map records in a dedicated screen with automatic saving and individual sharing."
    }},{id:"1.30.17-alpha.route-nav-stability",text:{
      ja:"経路情報作成を開いているときのアイコン表示を他の画面とそろえ、画面切り替え時にアイコンが消える問題を改善しました。",
      en:"The route icon now uses the standard selected style and stays visible during navigation."
    }},{id:"1.30.17-alpha.route-map-symbols",text:{
      ja:"経路作成の地図で地点はピン、道は線の形で表示し、選択するとどちらも赤くなるようにしました。",
      en:"Route creation shows places as pins and paths as lines, both turning red when selected."
    }},{id:"1.30.17-alpha.route-footer-save-status",text:{
      ja:"経路の自動保存状況を画面下の固定バーに表示するようにしました。",
      en:"Route autosave status is now visible in the fixed bottom bar."
    }},{id:"1.30.17-alpha.route-map-thumbnails",text:{
      ja:"経路に選んだ道・地点のサムネイルに周辺の地図を表示するようにしました。",
      en:"Route item thumbnails now show the surrounding map."
    }},{id:"1.30.17-alpha.route-library-editor",text:{
      ja:"既存の経路を一覧から開いて編集できるようにし、マップ画面で経路ボタンが表示されない不具合を修正しました。",
      en:"Edit existing routes from the route list. Fixed the missing route button on the map."
    }},{id:"1.30.17-alpha.route-library-delete",text:{
      ja:"「既存経路の編集」ボタンを見やすくし、一覧から自分が作成した経路を削除できるようにしました。",
      en:"Made the route library button clearer and added deletion for your own routes."
    }},{id:"1.30.17-alpha.split-publication-and-sharing",text:{
      ja:"道情報・地点情報の公開設定とユーザーへの共有を分け、共有ボタンから相手を選べるようにしました。",
      en:"Separated public visibility from sharing with individual users on path and place screens."
    }},{id:"1.30.17-alpha.publication-lock-icon",text:{
      ja:"道情報・地点情報の「公開設定」に鍵付きの目のアイコンを追加しました。",
      en:"Added a visibility lock icon to path and place publication settings."
    }},{id:"1.30.17-alpha.trace-close-icon",text:{
      ja:"道情報の保存確認で、右上の閉じるボタンを「×」だけにしました。",
      en:"The path save confirmation now displays only a close icon."
    }},{id:"1.30.17-alpha.checked-routes-on-map",text:{
      ja:"選んだ経路だけをマップに色分けして表示し、元の記録と経路の編集を選べるようにしました。",
      en:"Show selected routes in different colors and choose to edit a route or open the original record."
    }},{id:"1.30.17-alpha.map-nearby-tap-choices",text:{
      ja:"地図を指でタップしたとき、近くにある記録や経路も候補から開けるようにしました。",
      en:"Tapping the map now offers nearby records and routes as options."
    }},{id:"1.30.17-alpha.route-current-location-center",text:{
      ja:"経路情報作成の地図に「現在地の中央表示」スイッチを追加しました。",
      en:"Added a current-location centering switch to the route creation map."
    }},{id:"1.30.17-alpha.compact-path-detail-card",text:{
      ja:"道情報の詳細カードをコンパクトにし、公開の決定・削除・共有を下段にまとめました。",
      en:"Made the path details card more compact and grouped its actions in one row."
    }},{id:"1.30.17-alpha.route-original-symbols",text:{
      ja:"経路を色分けしても、地点情報のピンの形と道情報の線の太さが変わらないようにしました。",
      en:"Route colors now preserve the original place pins and path thickness."
    }},{id:"1.30.17-alpha.path-detail-icons",text:{
      ja:"道情報の詳細カードのアイコンを更新し、公開設定と一言メモの見出し・余白をそろえました。",
      en:"Updated path detail icons and aligned the visibility and memo sections."
    }},{id:"1.30.17-alpha.map-post-label-no-arrow",text:{
      ja:"地図をタップしたときの「地点情報の投稿」ボタンから矢印を外しました。",
      en:"Removed the arrow from the map popup’s place posting button."
    }},{id:"1.30.17-alpha.map-popup-action-labels",text:{
      ja:"地図の吹き出しで経路編集と道情報の詳細の文言を整え、ボタンの色をそろえました。",
      en:"Clarified route and path popup labels and unified button colors."
    }},{id:"1.30.17-alpha.map-popup-limit",text:{
      ja:"地図のタップ候補が多いときは拡大を案内し、拡大後は近い3件を先に表示するようにしました。",
      en:"Crowded map taps suggest zooming in and initially show only the three nearest choices."
    }},{id:"1.30.17-alpha.map-point-detail-label",text:{
      ja:"地図の吹き出しのボタン名を「この地点情報の詳細」に変更しました。",
      en:"Clarified the place details button label in the map popup."
    }},{id:"1.30.17-alpha.map-new-place-label",text:{
      ja:"地図の吹き出しのボタン名を「新しい地点情報の投稿」に変更しました。",
      en:"Clarified the new place posting button label in the map popup."
    }},{id:"1.30.17-alpha.uniform-switch-design",text:{
      ja:"アプリ内のON/OFFスイッチを、設定画面の「地図の表示」と同じ色・形に統一しました。",
      en:"Unified on/off switches with the Map Display settings design."
    }},{id:"1.30.17-alpha.path-memo-format",text:{
      ja:"道情報の一言メモの文字と余白を公開設定とそろえ、空欄の案内を追加しました。",
      en:"Aligned path memo typography and spacing with visibility settings and added an empty memo hint."
    }},{id:"1.30.17-alpha.restore-map-card-controls",text:{
      ja:"マップ下部の「地図情報表示」と「現在地中央」を元のカード表示に戻しました。",
      en:"Restored the original appearance of the Map Information and Center on Location cards."
    }},{id:"1.30.17-alpha.route-dialog-layout",text:{
      ja:"経路の共有先変更をチェック付きの「決定」で確定できるようにし、経路一覧を区切り線のある表示に整えました。",
      en:"Updated the route sharing confirmation and simplified the route list."
    }},{id:"1.30.17-alpha.place-block-sender",text:{
      ja:"地点情報の詳細から共有元をブロックできるようにしました。すでに共有された情報は残ります。",
      en:"Block future shares from the sender in place details without removing previous shares."
    }},{id:"1.30.17-alpha.share-notice-close-style",text:{
      ja:"共有通知の「閉じる」ボタンを更新通知と同じデザインにしました。",
      en:"Matched the sharing notification’s close button to the update banner."
    }},{id:"1.30.17-alpha.share-notice-detail-links",text:{
      ja:"共有通知をタップして、該当する地点や道の詳細を開けるようにしました。",
      en:"Open the shared place or path directly from its notification."
    }},{id:"1.30.17-alpha.recipient-roster",text:{
      ja:"共有された情報からオーナーと共有先を確認し、オーナーからの今後の共有をブロックできるようにしました。",
      en:"View the owner and recipients of shared information and block future shares from the owner."
    }},{id:"1.30.17-alpha.share-recipient-unavailable-message",text:{
      ja:"共有先が受け取れないときは、理由を明かさず共有先の変更を案内するようにしました。",
      en:"When a recipient cannot receive a share, the app suggests choosing another recipient without exposing why."
    }},{id:"1.30.17-alpha.place-unblock-sender",text:{
      ja:"地点情報の詳細でブロック済みの表示を保持し、その場で解除できるようにしました。",
      en:"Place details now keep the blocked status visible and allow unblocking."
    }},{id:"1.30.17-alpha.compact-share-roster",text:{
      ja:"共有情報をコンパクトにし、オーナーのブロック状態の確認・解除ができるようにしました。",
      en:"Made sharing details more compact and added the current block status and unblock action."
    }},{id:"1.30.17-alpha.share-roster-block-label",text:{
      ja:"共有情報のブロック済みの文言を「このユーザーはすでにブロックされています。」に変更しました。",
      en:"Clarified the blocked status label in sharing details."
    }},{id:"1.30.17-alpha.path-detail-block-sender",text:{
      ja:"共有された道情報の詳細カードからも、共有元をブロック・解除できるようにしました。",
      en:"Block or unblock the sender directly from a shared path card."
    }},{id:"1.30.17-alpha.place-inline-publication",text:{
      ja:"地点情報の投稿・詳細で「StepBy内に公開」とスイッチを同じ行に配置しました。",
      en:"Place posting and details now show the StepBy publication switch beside its heading."
    }},{id:"1.30.17-alpha.atomic-sharing-and-shared-memo",text:{
      ja:"道・地点の共有先変更を一括で確定し、共有された道の一言メモを受け取った側でも編集できるようにしました。",
      en:"Apply path and place recipient changes atomically and let direct recipients edit shared path memos."
    }},{id:"1.30.17-alpha.copy-shared-route",text:{
      ja:"共有された経路をそのまま共同編集するか、自分だけの経路としてコピーできるようにしました。",
      en:"Edit a shared route together or copy it into a private route of your own."
    }},{id:"1.30.17-alpha.record-share-result",text:{
      ja:"道・地点の記録は保存できても共有に失敗したとき、保存済みであることと次に取れる操作をお知らせします。",
      en:"If a path or place is saved but sharing fails, the app confirms the save and explains what to do next."
    }},{id:"1.30.17-alpha.collaborative-path-share",text:{
      ja:"共有された元の経路に自分の道情報を追加すると、オーナーが道情報だけでも開けるようになりました。経路のコピーは非公開のままです。",
      en:"Adding your own path to the original shared route can share the path directly with its owner. Copies stay private."
    }},{id:"1.30.17-alpha.route-library-copy",text:{
      ja:"経路一覧から、自分の経路も共有された経路もコピーできるようにしました。",
      en:"Copy either your own or a shared route directly from the route list."
    }},{id:"1.30.17-alpha.route-copy-confirmation",text:{
      ja:"経路のコピーを保存したあとに、元の経路名とコピーの公開範囲を表示するようにしました。",
      en:"After saving a route copy, the app shows the original route name and confirms the copy is private."
    }},{id:"1.30.17-alpha.route-library-owner-label",text:{
      ja:"経路一覧のオーナー欄を、アイコンなしの「オーナー：〇〇」表記にしました。",
      en:"The route list now shows the owner’s name without an avatar."
    }},{id:"1.30.17-alpha.route-library-aligned-controls",text:{
      ja:"経路一覧の表示チェック・コピー・削除を、各行で同じ位置にそろえました。",
      en:"Aligned the display, copy, and delete controls across route rows."
    }},{id:"1.30.17-alpha.account-route-display",text:{
      ja:"経路をマップに表示する設定を、同じアカウントの端末で共有するようにしました。",
      en:"Route visibility on the map now follows your account across devices."
    }},{id:"1.30.17-alpha.place-publication-section-style",text:{
      ja:"地点情報の投稿で「StepBy内に公開」の枠を外し、ほかの小見出しと書式をそろえました。",
      en:"The place posting publication switch now uses the same unframed heading style as other sections."
    }},{id:"1.30.17-alpha.place-detail-publication-unframed",text:{
      ja:"地点情報の詳細でも「StepBy内に公開」の白い枠を外し、投稿画面と同じ小見出しにそろえました。",
      en:"Place details now use the same unframed publication heading as place posting."
    }},{id:"1.30.17-alpha.map-tap-minimum-zoom",text:{
      ja:"広域地図では候補数に関係なく拡大を案内し、ズームレベル17以上で詳細候補を表示するようにしました。",
      en:"Map taps now prompt for zooming in below zoom level 17, regardless of the number of nearby records."
    }},{id:"1.30.17-alpha.wide-map-memory",text:{
      ja:"広域地図でOSM情報の区画計算が大量のメモリを消費し、操作不能になる問題を修正しました。",
      en:"Fixed excessive memory use when calculating OSM tiles at very wide map zooms."
    }},{id:"1.30.17-alpha.place-detail-footer",text:{
      ja:"地点情報の詳細の決定・削除・共有ボタンを画面下部にまとめ、道情報の詳細カードとそろえました。",
      en:"Aligned the place detail footer with path details: confirm, delete, and share."
    }},{id:"1.30.17-alpha.map-error-terminology",text:{
      ja:"地図情報の取得エラーで、旧称の「軌跡データ」を「道情報」に変更しました。",
      en:"Map loading errors now use the current term for path information."
    }},{id:"1.30.17-alpha.private-map-startup",text:{
      ja:"マップ起動時に非公開情報が一瞬表示される問題を修正し、スイッチがOFFの間は公開情報だけを取得します。",
      en:"Fixed a startup flash of private map information by requesting public records only while the private switch is off."
    }},{id:"1.30.17-alpha.map-return-state",text:{
      ja:"別画面からマップに戻った際に、地図の位置・縮尺と非公開情報表示スイッチを復元します。",
      en:"Returning to the map restores its viewport and private-information switch."
    }}],labels:{ja:{title:"α版の更新 v1.30.17-alpha",close:"閉じる"},en:{title:"Alpha update v1.30.17-alpha",close:"Close"}}
  });

  const SEEN_ITEM_KEY_PREFIX = "stepby.changelog.seenItems.v2.";
  let showPromise = null;

  function currentLanguage() {
    const lang = String(document.documentElement.lang || "ja").toLowerCase();
    if (lang.startsWith("en")) return "en";
    if (lang.startsWith("hi")) return "hi";
    return "ja";
  }

  function currentUserScope() {
    try {
      const token = localStorage.getItem("access_token.v1") || "";
      const payloadPart = token.split(".")[1];
      if (!payloadPart) return "signed-out";
      const normalized = payloadPart.replace(/-/g, "+").replace(/_/g, "/");
      const bytes = atob(normalized);
      const encoded = Array.from(bytes, (char) =>
        `%${char.charCodeAt(0).toString(16).padStart(2, "0")}`).join("");
      const payload = JSON.parse(decodeURIComponent(encoded));
      const userId = Number(payload && payload.sub);
      return Number.isFinite(userId) && userId > 0 ? `user-${Math.trunc(userId)}` : "signed-out";
    } catch {
      return "signed-out";
    }
  }

  function localSeenItems(scope) {
    try {
      const parsed = JSON.parse(localStorage.getItem(`${SEEN_ITEM_KEY_PREFIX}${scope}`) || "[]");
      return new Set(Array.isArray(parsed) ? parsed.filter((id) => typeof id === "string") : []);
    } catch {
      return new Set();
    }
  }

  function saveLocalSeenItems(scope, itemIds) {
    try {
      localStorage.setItem(`${SEEN_ITEM_KEY_PREFIX}${scope}`, JSON.stringify(Array.from(itemIds)));
    } catch {}
  }

  function authFetch(path, init) {
    if (globalScope.AuthToken && typeof globalScope.AuthToken.authFetch === "function") {
      return globalScope.AuthToken.authFetch(path, init);
    }
    return fetch(path, init);
  }

  async function serverSeenItems() {
    try {
      const response = await authFetch("/api/changelog-views", { cache: "no-store" });
      if (!response.ok) return null;
      const body = await response.json();
      return new Set((body.items || []).map((item) => item.itemId).filter(Boolean));
    } catch {
      return null;
    }
  }

  function findItem(itemId) {
    for (const entry of entries) {
      const item = entry.items.find((candidate) => candidate.id === itemId);
      if (item) return { entry, item };
    }
    return null;
  }

  async function recordItems(itemIds, language) {
    const grouped = new Map();
    itemIds.forEach((itemId) => {
      const found = findItem(itemId);
      if (!found) return;
      if (!grouped.has(found.entry.version)) grouped.set(found.entry.version, []);
      grouped.get(found.entry.version).push({
        itemId,
        text: found.item.text[language] || found.item.text.ja,
      });
    });
    for (const [version, items] of grouped) {
      if (!items.length) continue;
      try {
        await authFetch("/api/changelog-views", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ version, language, items }),
        });
      } catch {}
    }
  }

  function renderBanner(latest, visibleItems, language) {
    const labels = latest.labels[language] || latest.labels.ja;
    const banner = document.createElement("aside");
    banner.id = "map-changelog-banner";
    banner.className = "map-changelog-banner";
    banner.setAttribute("role", "status");
    banner.setAttribute("aria-live", "polite");

    const copy = document.createElement("div");
    copy.className = "map-changelog-copy";
    const title = document.createElement("strong");
    title.className = "map-changelog-title";
    title.textContent = labels.title;
    const list = document.createElement("ul");
    list.className = "map-changelog-list";
    visibleItems.forEach((item) => {
      const listItem = document.createElement("li");
      listItem.dataset.changelogItemId = item.id;
      listItem.textContent = item.text[language] || item.text.ja;
      list.appendChild(listItem);
    });
    copy.append(title, list);

    const close = document.createElement("button");
    close.type = "button";
    close.className = "map-changelog-close";
    close.textContent = labels.close;
    close.setAttribute("aria-label", labels.close);
    close.addEventListener("click", () => {
      banner.classList.remove("is-visible");
      window.setTimeout(() => banner.remove(), 220);
    });

    banner.append(copy, close);
    const anchor = document.querySelector(".map-app-bar-spacer");
    if (anchor) anchor.insertAdjacentElement("afterend", banner);
    else document.body.prepend(banner);
    requestAnimationFrame(() => banner.classList.add("is-visible"));
  }

  async function showLatestOnce() {
    const latest = entries[0];
    if (!latest || document.getElementById("map-changelog-banner")) return false;
    const language = currentLanguage();
    const scope = currentUserScope();
    const localItems = localSeenItems(scope);
    const remoteItems = await serverSeenItems();
    const seenItems = new Set([...localItems, ...(remoteItems || [])]);

    // 以前オフラインで記録した項目も、通信復帰時にユーザー単位のサーバー記録へ同期する。
    if (localItems.size) void recordItems(localItems, language);

    const visibleItems = latest.items.filter((item) => !seenItems.has(item.id));
    if (!visibleItems.length) return false;
    renderBanner(latest, visibleItems, language);

    visibleItems.forEach((item) => seenItems.add(item.id));
    saveLocalSeenItems(scope, seenItems);
    void recordItems(new Set(visibleItems.map((item) => item.id)), language);
    return true;
  }

  function showLatest() {
    if (!showPromise) showPromise = showLatestOnce().finally(() => { showPromise = null; });
    return showPromise;
  }

  globalScope.StepByChangelog = Object.freeze({
    entries,
    latestVersion: entries[0].version,
    showLatest,
  });
})(window);
