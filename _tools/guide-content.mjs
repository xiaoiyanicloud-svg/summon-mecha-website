// 三语依次为中文、英文、日文。只在内容有实质变动时更新日期。
export const guides = {
  partners: {
    key: 'partner.guide', image: 'sol-education', updated: '2026-12-28',
    alt: ['团队共同调试机器人原型', 'A team testing a robot prototype', 'ロボットの試作機を調整するチーム'],
    title: ['机器人项目合作指南', 'How to partner with SUMMON MECHA', 'ロボット事業の提携ガイド'],
    summary: [
      '召唤机甲欢迎机器人厂商、开发者、渠道商、场地方、活动团队和运维服务商参与项目。你可以只负责自己擅长的一环，无需自建本地交付团队。',
      'Supply equipment, develop software, refer clients, host a pilot, design an event or run on-site operations. You can participate without a local deployment team.',
      '機材提供、技術連携、案件紹介、実証場所の提供、企画制作、現地運用のいずれかでご参加いただけます。自社で現地運用チームを持つ必要はありません。'
    ],
    sections: [
      [
        ['只有设备或软件，如何参与？', 'How can we contribute just the hardware or software?', '機材やソフトだけでも参加できますか？'],
        ['设备供应商可以列出可出借的样机、档期和接口。开发者可以说明适配的机型、软件版本和已完成的测试。例如，展会讲解可以由厂商提供样机，开发者接入讲解软件。双方在彩排前商定谁来操作机器人。',
         'Suppliers can list demo units, available dates and supported interfaces. Developers can share compatible models, software versions and test results. For a booth presentation, a supplier could lend a robot and a developer could install the narration software. Agree on who will operate the robot before rehearsal.',
         '機材を提供する場合は貸し出せる機種、期間、対応インターフェースを、ソフトを提供する場合は対応機種、バージョン、検証結果をお知らせください。例えば展示会では、メーカーが機体を貸し出し、開発者が商品案内ソフトを組み込みます。操作担当はリハーサル前に決めておきます。']
      ],
      [
        ['有客户或场地，尚未确定机型怎么办？','What if we have a client or venue but no robot in mind?','顧客や会場だけが決まっていても相談できますか？'],
        ['先描述项目目标和场地。例如，商场希望把中庭访客引导至快闪店，渠道伙伴可以介绍活动计划，场地方提供路线和高峰时段，策划方设计互动内容。首次沟通可用匿名项目概要，无需提供客户名单。',
         'Describe the outcome and the site. To guide shoppers from an atrium to a pop-up store, an agency could introduce the campaign, the venue could map the route and peak hours, and a creative team could design the interaction. An anonymized brief is enough for a first conversation.',
         '目的と場所からご相談ください。例えば商業施設の中央広場から期間限定店へお客様を案内する場合、代理店が企画を紹介し、施設側が経路と混雑する時間帯を伝え、制作会社が声かけや演出を考えます。初回は顧客名を伏せた概要で十分です。']
      ],
      [
        ['首次联系要提供什么？','What should the first message include?','初回の相談に必要な情報は何ですか？'],
        ['选择最贴近的合作方向，写明能提供什么、想解决哪个问题、可参与的地区和时间。多种角色可以写在同一条留言中。合作团队会在两个工作日内联系你，具体分工、费用和合作范围再由双方确认。',
         'Choose the closest role and describe your contribution, the problem to solve, location and timing. Mention any additional roles in the same note. Our partnerships team replies within two business days. Scope, fees and responsibilities are agreed separately.',
         '最も近い役割を選び、提供できるもの、解決したい課題、地域、時期をご記入ください。複数の役割は同じ欄に書けます。担当者が2営業日以内にご連絡し、分担や費用、対象範囲は個別に相談します。']
      ],
      [
        ['试点前如何约定分工和验收？','How do we divide responsibilities and evaluate a pilot?','実証前に役割分担と評価基準をどう決めますか？'],
        ['先约定一项能现场验证的任务。例如，让机器人按脚本讲解一款产品，遇到询价时引导访客找销售。明确谁提供设备、维护软件、协调场地，以及演示中断时谁来接手。使用品牌素材、客户数据或接口前，先确认授权范围。提交合作意向不代表取得代理权、认证或订单。',
         'Agree on a task you can test. For example, have the robot present a product from a script and refer pricing questions to a salesperson. Assign responsibility for equipment, software support, venue coordination and taking over if the demo stops. Check permissions for brand assets, customer data and APIs. An inquiry grants no distribution rights, certification or orders.',
         'まず実演で確かめる項目を決めます。例えば、台本どおりに商品を一つ紹介し、価格を聞かれたら営業担当者に案内できるかを確認します。機材の提供、ソフトの保守、会場との調整、実演中断時の対応も分担します。ブランド素材、顧客データ、APIの利用許可も確認してください。お問い合わせだけで代理権の付与、認定、受注が決まることはありません。']
      ]
    ],
    brief: [
      ['能提供的设备、技术、场地或项目机会', 'Equipment, skills, venues or projects you can offer', '提供できる機材、技術、会場、紹介できる案件'],
      ['可以参与的城市、时间和想试点的任务', 'City, available dates and the task to test', '参加できる地域と時期、試したい作業'],
      ['能承担的工作和希望伙伴补足的部分', 'What you can handle and where you need help', '自社で担当できることと協力を依頼したいこと']
    ],
    example: [
      '我们开发了中英双语讲解软件，想在上海用半天测试产品介绍和销售转接。我们负责脚本和接口调试。能否帮忙联系提供样机的厂商和试演场地？',
      'We built software for product demos in English and Mandarin. We want to test the presentation and sales handoff in a half-day session in Shanghai. We can handle the script and integration. Can you help us find a robot supplier and a venue?',
      '日英の製品案内ソフトを開発しました。大阪で半日ほど、製品紹介から営業担当者への引き継ぎまでを試したいです。台本の作成と接続テストは当社で行います。デモ機を貸し出せるメーカーと会場をご紹介いただけますか？'
    ]
  },
  'trade-show-robots': {
    key: 'guides.exhibition', image: 'scene-events', updated: '2026-12-28',
    alt: ['人形机器人在展台迎接参观者的示意图', 'Illustration of a humanoid greeting trade show visitors', '展示ブースで来場者を迎える人型ロボットのイメージ'],
    title: ['展会机器人租赁指南','How to rent a robot for a trade show','展示会向けロボットの借り方'],
    summary: [
      '租机器人参展，先决定它负责招呼来宾、讲解展品，还是把有兴趣的访客引荐给销售。任务、展位动线和排练时间会直接影响选型与报价。',
      'Will the robot greet visitors, present a product or introduce people to your sales team? The task, booth layout and rehearsal time affect the choice of robot and the rental quote.',
      '展示会では呼び込み、商品説明、商談への引き継ぎのどこをロボットに任せるかを決めます。必要な機材と費用はブースの動線やリハーサル時間でも変わります。'
    ],
    sections: [
      [
        ['定点讲解还是移动迎宾？','Stationary demo or mobile greeting?','定位置での説明と移動案内のどちらが適切ですか？'],
        ['展位狭窄、通道拥挤时，可优先评估在展品旁定点讲解。若需要从入口引导到演示台，先用展位图标出起终点、排队区和停靠点，并向主办方确认允许活动的范围。',
         'For a compact booth or busy aisle, start with a stationary presentation beside the product. For a guided walk, mark the start, destination, queue and stopping points on a floor plan and check the permitted area with the organizer.',
         'ブースが狭い場合や通路が混み合う場合は、展示品の横にロボットを置いて説明する方法が候補です。入口から実演台まで案内する場合は、出発点、到着点、待機列、停止位置を図面に記し、主催者に移動可能な範囲を確認します。']
      ],
      [
        ['如何让讲解自然转入人工接待？','How does the robot hand off to sales?','説明から商談へどう引き継ぎますか？'],
        ['开场后只讲一个产品亮点，再给访客一个明确的去处，例如“想看实际操作，请到右侧演示台”。遇到询价、技术细节或听不清的问题，转交指定的展台人员。请品牌方逐一确认各语言版本的脚本和产品名读音。',
         'Open with a greeting, highlight one benefit and offer a next step such as “See it in action at the demo table on your right.” Refer pricing, technical questions and unclear requests to a designated staff member. Ask the brand team to approve scripts and product pronunciations in each language.',
         '挨拶のあとに製品の特長を一つ紹介し、「実演をご希望の方は右手の実演台へどうぞ」などと行き先を伝えます。価格や技術に関する質問、聞き取れなかった質問は担当者に引き継ぎます。台本と製品名の読み方は、言語ごとにブランド担当者に確認してもらいます。']
      ],
      [
        ['进场后如何排练？','What should we test before opening?','開場前に何を確認しますか？'],
        ['按正式音量播放现场音乐，测试识别、播报和人工接管。让一名同事扮演访客，从进场到转交销售走完一轮。网络不稳定时，确认能否改用预录讲解或由主持人接替。',
         'Test speech recognition, audio and staff takeover with the show music at its planned volume. Have a teammate walk through the entire visitor journey. Decide whether prerecorded narration or a presenter can take over if connectivity drops.',
         '本番と同じ音量で音楽を流し、音声認識や案内の聞き取りやすさを確認します。スタッフの一人が来場者役になり、入場から営業担当者への引き継ぎまでを通して練習します。通信が途切れた場合は、録音した案内を流せるか、司会者が引き継げるかも確かめます。']
      ],
      [
        ['一天的展会如何估算租赁费用？','What goes into a one-day rental quote?','1日だけの出展では何が費用に含まれますか？'],
        ['活动可以按天询价。请把布展、彩排和撤场时间与对外开放时间分开列出。比较报价时，逐项核对设备台数、运输与调试、操作员班次、语言版本、定制动作和技术支持。机型与档期由顾问确认。',
         'Request a day rate and list setup, rehearsal, show and teardown hours separately. Compare units, transport, commissioning, operator shifts, language versions, custom movements and support. An advisor confirms the model and availability.',
         '1日単位で見積もりを依頼できます。搬入、リハーサル、開場、撤収の時間を分けて伝えましょう。台数、輸送と設置調整、オペレーターの勤務時間、対応言語、動作のカスタマイズ、技術サポートの内訳を比較し、機種と空き状況は担当者に確認します。']
      ]
    ],
    brief: [
      ['参展城市、展期和可进场彩排的时间', 'City, show dates and rehearsal access times', '開催地、会期、搬入とリハーサルができる時間'],
      ['展位尺寸、讲解位置和允许移动的范围', 'Booth size, demo location and permitted routes', 'ブースの広さ、説明する位置、移動できる範囲'],
      ['讲解的产品、所需语言和接待访客的人员', 'Products, languages and staff who will take questions', '紹介する製品、対応言語、質問を引き継ぐ担当者']
    ],
    example: [
      '我们 5 月 8 日至 9 日在上海参展，前一晚可进场彩排。展位宽 6 米，希望机器人在展品旁用中英文轮流介绍两款产品，由销售回答问题。设备、彩排和操作员各需多少费用？',
      'We are exhibiting in Chicago on May 8 and 9, with time to rehearse the night before. We want a stationary robot in our 20-foot booth to present two products in English and Spanish. Sales staff will take questions. Can you quote the robot, rehearsal and operator separately?',
      '5月8日と9日に東京で出展します。前夜に搬入とリハーサルが可能です。幅6mのブースで、展示品の横から製品2点を日本語と英語で紹介し、質問には営業担当者が答えます。機材、リハーサル、オペレーターの費用を分けて見積もっていただけますか？'
    ]
  },
  'mall-robots': {
    key: 'guides.mall', image: 'scene-retail', updated: '2026-12-28',
    alt: ['商场导览机器人向顾客指路的示意图','Illustration of a guide robot directing a shopper','商業施設で道案内をするロボットのイメージ'],
    title: ['商场机器人活动策划指南','Planning a robot event at a mall','商業施設のロボットイベント企画'],
    summary: ['商场开业或节日活动可用机器人迎宾、指路、互动合影。先选一个可观察的目标，再确认高峰客流、互动点位和人员分工，最后比较单日与驻场方案。','Use a robot to greet shoppers, guide visitors or host a photo stop. Define one measurable goal, check peak traffic and staffing, then compare single-day and seasonal rentals.','オープン記念企画や季節の催事では、お出迎え、道案内、記念撮影などから目的を一つ選びます。混雑する時間帯や設置場所、スタッフの役割を整理し、1日だけの利用と連日の利用を比べましょう。'],
    sections: [
      [
        ['迎宾、导览和合影怎么选？','Greeting, wayfinding or photos?','出迎え、道案内、撮影はどう選びますか？'],
        ['想让顾客知道活动位置，优先在入口做简短指引。希望顾客参与品牌体验，可以在中庭规划定点合影。若目标是到店，先约定店员接手的位置，再决定是否需要机器人移动带路。',
         'Use a short entrance greeting for directions to an event. For brand engagement, consider a fixed photo stop in the atrium. To bring shoppers to a store, choose where store staff will receive them before planning any mobile route.',
         '催事の場所を知らせるには入口での短い案内が、ブランドを身近に感じてもらうには中央広場での記念撮影が向いています。店舗に案内する場合は、店員が出迎える場所を先に決めてから、ロボットが先導する必要があるかを検討します。']
      ],
      [
        ['高峰时段怎么安排互动？','How do we plan for peak foot traffic?','混雑時の運用はどう決めますか？'],
        ['在平面图上分出通道、等候区和互动区，再到现场试走。以合影为例，从一组顾客入场计时，直到下一组可以入场。把这段时间与高峰时顾客到达的间隔比较，判断队伍会不会越排越长。与商场约定何时暂停移动、改为定点展示，以及谁来引导排队。',
         'Mark walkways, waiting areas and activity zones on a floor plan, then walk the site. For photos, time each group from entry until the next can join. If groups arrive faster than that at peak times, the line will grow. Agree with mall staff on who manages the line and when to switch to a stationary demo.',
         '通路、待機列、体験スペースを図面で分け、現地で動線を確認します。撮影会なら、1組が入場してから次の組を迎えられるまでの時間を測ります。混雑時にそれより短い間隔でお客様が来れば、列は伸びていきます。ロボットの移動を止めて定位置での演出に切り替える条件と、列を誘導する担当者を施設側と決めましょう。']
      ],
      [
        ['单日活动和连续驻场有哪些费用差异？','How do seasonal costs differ from a one-day event?','1日だけの利用と連日の利用で費用はどう変わりますか？'],
        ['单日看进撤场、设备和操作员工时。多日驻场还要核对闭店后保管、充电位置、交接班和内容更新。要求报价写明每日服务时段、周末增派人员和维护是否包含在内。',
         'Compare setup, removal, equipment and operator hours for one day. A longer run adds overnight storage, charging, shift changes and content updates. Ask which hours, weekend staffing and maintenance the quote covers.',
         '1日の場合は搬入出、機材、オペレーターの勤務時間を比べます。連日使う場合は閉店後の保管、充電場所、交代時の引き継ぎ、コンテンツ更新も確認します。見積もりには、毎日の稼働時間、週末の増員、保守の費用がどこまで含まれるかを明記してもらいましょう。']
      ],
      [
        ['如何判断试点是否值得延长？','How do we decide whether to extend a pilot?','実施期間を延長する判断材料は何ですか？'],
        ['按小时记录完成互动次数、排队中断和需要人工接替的原因。若目标是引导到店，可以让门店记录到达次数。在相近时段对比两套话术，避免把总客流直接当成活动效果。',
         'Track completed interactions, queue interruptions and reasons for staff takeovers by hour. For a wayfinding pilot, ask the store to count arrivals. Compare scripts in similar time slots and distinguish overall foot traffic from actual participation.',
         '1時間ごとに体験を終えた組数と受付を一時停止した回数、スタッフが対応を引き継いだ理由を記録します。店舗への案内が目的なら、実際に来店した人数を店舗側で数えます。時間帯をそろえて2種類の声かけを試し、通行人数と参加人数を分けて比較しましょう。']
      ]
    ],
    brief: [
      ['商场所在城市、活动日期和每日时段', 'City, event dates and daily operating hours', '施設の所在地、開催日、各日の実施時間'],
      ['互动地点、活动形式和预计客流高峰', 'Activity location, format and expected peak times', '館内の実施場所、企画内容、混雑が予想される時間帯'],
      ['谁负责引导排队，闭店后设备放在哪里', 'Who manages the line and where equipment stays overnight', '列を誘導する担当者と閉店後の機材保管場所']
    ],
    example: [
      '纽约一家商场 6 月开业，计划周六和周日每天下午 2 点到 6 点在中庭安排机器人合影，预计 4 点最忙。商场负责引导排队，可提供夜间库房。只做开业周末和连做四个周末，设备、操作和维护费用各是多少？',
      'Our New York mall opens in June. We want shoppers to pose for photos with a robot in the atrium on Saturdays and Sundays from 2 to 6 pm. We expect a peak around 4. We can manage the line and store the robot overnight. Can you compare equipment, staffing and maintenance for opening weekend versus four weekends?',
      '6月に東京で開業する商業施設で、土日の14時から18時まで中央広場でロボットとの撮影会を企画しています。混雑のピークは16時ごろです。列の誘導と夜間の機材保管は施設側で対応します。開業後最初の土日だけの場合と4週連続の土日で、機材費、人件費、保守費を比較できますか？'
    ]
  },
  'hotel-delivery-robots': {
    key: 'guides.hotel', image: 'scene-hospitality', updated: '2026-12-28',
    alt: ['酒店电梯前的客房配送机器人示意图','Illustration of a delivery robot by a hotel elevator','ホテルのエレベーター前の配送ロボットのイメージ'],
    title: ['酒店配送机器人试点指南','How to pilot a hotel delivery robot','ホテルでの配送ロボットの試験運用'],
    summary: ['评估酒店配送机器人，先走一遍从前台取件、乘梯、送至客房到返回充电点的完整路线。跨楼层自动配送取决于电梯、门禁和通知系统能否配合。','Trace a round trip from reception to the guest room and back to the charger. Automated floor-to-floor delivery depends on elevator, access control and notification compatibility.','フロントから客室までの往復と充電場所を確認します。複数階での自動配送には、エレベーター、入退室管理、到着通知との連携可否の確認が必要です。'],
    sections: [
      [
        ['勘查前需要准备哪些信息？','What should we prepare for a site survey?','現地調査の前に何を準備しますか？'],
        ['列出物品尺寸、重量、最忙一小时的配送单量和目标楼层。在路线图上标出门槛、地毯、窄通道、门禁和网络盲区。确认前台如何装载、住客如何取件，以及无人领取时物品退到哪里、由谁接收。',
         'List item sizes and weights, delivery requests during the busiest hour and destination floors. Mark thresholds, carpets, narrow passages, locked doors and network gaps on the route. Decide how staff load items, how guests collect them and who receives unclaimed items on return.',
         '荷物の大きさと重さ、最も忙しい1時間の配送依頼件数、配送先の階をまとめます。段差、カーペット、狭い通路、施錠された扉、電波の弱い場所を図面に記します。フロントでの積み込み方法と客室での受け取り方法、不在時の返却先と担当者を決めます。']
      ],
      [
        ['电梯无法对接还能试用吗？','Can we run a pilot without an elevator integration?','エレベーター連携が未確定でも試せますか？'],
        ['可以先评估同层配送，或在固定交接点由员工接力。跨层试点前，请酒店工程部与电梯维保方确认型号、授权接口和测试窗口，验证呼梯、选层、进出与异常返回后再决定范围。',
         'Start by evaluating a single-floor route or a fixed handoff to staff. Before a multi-floor trial, ask hotel engineering and the elevator provider to confirm model, approved interfaces and test access. Verify calling, floor selection, entry, exit and recovery.',
         '同じ階での配送や、決めた場所でスタッフに引き継ぐ方法から検討できます。複数階で試す前に、ホテルの設備担当者とエレベーター保守会社に機種、許可された接続方法、試験できる時間帯を確認します。呼び出し、行き先階の指定、乗り降り、異常時の復帰を試してから運用範囲を決めます。']
      ],
      [
        ['试运行怎样验收？','What counts as a successful test run?','試験運用では何を評価しますか？'],
        ['先选一条典型路线，分别测试正常取件、无人响应和通道临时受阻。记录每次送达用时、人工接管次数，以及机器人能否返回充电点并开始充电。酒店与实施方应提前约定等多久、超时由谁接手。',
         'Choose a representative route. Test collection, an unanswered notification and a temporarily blocked path. Log delivery time, staff interventions and return to charging. Agree in advance on acceptable waits and who handles exceptions.',
         '代表的な経路を一つ選び、通常の受け取り、応答がない場合、通路が一時的にふさがった場合を試します。配達にかかった時間、スタッフが介入した回数、充電場所に戻って充電を開始できたかを記録します。待機時間の上限と、超過時に誰が引き継ぐかを事前に決めておきます。']
      ],
      [
        ['租用和采购时如何比较总费用？','How do rental and purchase quotes compare?','レンタルと購入の総費用はどう比べますか？'],
        ['以同样的楼层、服务时段和评估周期比较。拆分设备、地图制作、门禁与电梯对接、培训和维护费用。单独询问接口授权、系统升级后的复测与故障期间的替代方案，由合同明确承担方。',
         'Use the same floors, operating hours and comparison period. Separate equipment, mapping, access and elevator integration, training and maintenance. Ask who pays for licenses, retesting after upgrades and fallback service during downtime.',
         '対象階、稼働時間、比較期間をそろえ、機材、地図作成、扉やエレベーターとの連携、研修、保守に分けます。接続許諾、更新後の再試験、故障時の代替対応の負担者も契約前に確認します。']
      ]
    ],
    brief: [
      ['酒店所在城市、取件位置和送达楼层', 'City, pickup point and destination floors', 'ホテルの所在地、荷物の受け取り場所、配送先の階'],
      ['配送物品的种类和最忙一小时的单量', 'Items to deliver and requests during the busiest hour', '届ける品物と最も忙しい1時間のおよその件数'],
      ['电梯和门禁对接进度、异常时的接手人', 'Elevator and door access status, plus a backup contact', 'エレベーターと扉の連携状況、トラブル時の担当者']
    ],
    example: [
      '我们在上海经营一家酒店，想从一楼前台给六楼客房送毛巾和洗漱用品，晚间高峰每小时约 6 单。走廊无门禁，电梯接口待确认，送不到时由前台接手。能否先在六楼布草间取件试跑？跨层配送还需要哪些投入？',
      'Our hotel in Los Angeles wants to send towels and toiletries from reception to sixth-floor rooms. We get about six requests an hour on busy evenings. Hallways are open, elevator access is unconfirmed and reception can step in. Can we start from the sixth-floor linen room? What would elevator integration add to the cost?',
      '大阪のホテルで、1階のフロントから6階の客室へタオルやアメニティを届けたいです。夜のピーク時は1時間に約6件です。廊下に施錠扉はなく、エレベーター連携は確認中です。配送できない場合はフロントが引き継ぎます。まず6階のリネン室から試せますか？ 階をまたぐ場合の追加費用も教えてください。'
    ]
  }
};
