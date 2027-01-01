import{E as e,M as t,O as n,T as r,U as i,Y as a,gt as o,h as s,l as c,mt as l,o as u,p as d,r as f,s as p,u as m}from"./runtime-core.esm-bundler-D-giK6ON.js";import{J as h,L as g,Z as _,o as ee,u as te,w as ne}from"./useAuth-50Lv4MKz.js";import{C as re,S as ie,Y as ae,b as v,l as oe,s as se,u as ce,v as le,x as ue,y}from"./index-DwVrbmu0.js";import{i as b}from"./text-Cc8He0Ar.js";var x={long:`句子太长`,fragment:`可能不完整`,contraction:`缩写`,informal:`口语化用词`,starter:`句首连词`,splice:`逗号连句`,agreement:`主谓一致`,article:`冠词 a/an`,repeat:`重复用词`,capital:`句首大写`,"first-person":`小作文用了“我”`},S=35,C={"don't":`do not`,"doesn't":`does not`,"didn't":`did not`,"can't":`cannot`,"won't":`will not`,"isn't":`is not`,"aren't":`are not`,"wasn't":`was not`,"weren't":`were not`,"haven't":`have not`,"hasn't":`has not`,"shouldn't":`should not`,"wouldn't":`would not`,"couldn't":`could not`,"it's":`it is`,"that's":`that is`,"there's":`there is`,"i'm":`I am`,"they're":`they are`,"we're":`we are`,"you're":`you are`,"let's":`let us`},w=[[/\ba lot of\b/i,`a great deal of / many / much`],[/\blots of\b/i,`many / a large number of`],[/\bkids\b/i,`children`],[/\bstuff\b/i,`具体名词（如 items, materials）`],[/\bgonna\b/i,`going to`],[/\bwanna\b/i,`want to`],[/\bok(?:ay)?\b/i,`acceptable / satisfactory`],[/\bpretty (?:good|bad|much|big)\b/i,`fairly / rather / considerably`],[/\bnowadays,? more and more\b/i,`an increasing number of`],[/\bget (?:better|worse|bigger|smaller)\b/i,`improve / deteriorate / increase / decrease`],[/\b(?:really|super) (?:good|bad|important|big)\b/i,`换更准确的形容词（如 crucial, significant）`]],T=new Set(`the,a,an,and,or,but,of,to,in,on,at,for,with,by,from,as,is,are,was,were,be,been,being,this,that,these,those,it,its,they,their,them,he,she,his,her,we,our,you,your,i,my,me,not,no,so,than,then,which,who,whom,whose,what,when,where,while,there,here,have,has,had,do,does,did,can,could,will,would,should,may,might,must,also,more,most,such,some,many,much,other,into,about,over,between,both,each,very,only`.split(`,`)),E=/^(?:hour|honest|honou?r|heir)/i,D=/^(?:uni|use|usu|uti|eu|one|once|ewe|ur[ao])/i,O=/\b(?:does|did|do|will|would|can|could|should|may|might|must|shall|to)\s+$/i;function k(e){return e.match(/[a-z]+(?:'[a-z]+)?/gi)??[]}function de(e,t){let n=[],r=k(e);r.length>S&&n.push({type:`long`,label:x.long,tip:`这句有 ${r.length} 个词，考官不容易读顺；可以在 and / which 处拆成两句。`});let i=r[0]?.toLowerCase()??``;/^(?:because|although|though|whereas|which|since|if|when|while)$/.test(i)&&!e.includes(`,`)?n.push({type:`fragment`,label:x.fragment,tip:`以 ${r[0]} 开头的从句后面要接主句（用逗号隔开），否则是不完整的句子。`,match:r[0]}):r.length>0&&r.length<4&&!/[?!]$/.test(e.trim())&&n.push({type:`fragment`,label:x.fragment,tip:`这句太短，可能缺主语或谓语；和前后句合并试试。`});let a=e.trim().replace(/^["'“‘(]+/,``)[0]??``;/[a-z]/.test(a)&&n.push({type:`capital`,label:x.capital,tip:`句子第一个字母要大写。`,match:r[0]});for(let e of r){let t=C[e.toLowerCase().replace(`’`,`'`)];if(t){n.push({type:`contraction`,label:x.contraction,tip:`学术写作不用缩写：${e} → ${t}`,match:e});break}}let o=w.map(([t,n])=>[e.match(t)?.[0],n]).filter(e=>!!e[0]);if(o.length&&n.push({type:`informal`,label:x.informal,tip:`偏口语，可以换掉：${o.map(([e,t])=>`“${e}” → ${t}`).join(`；`)}`,match:o[0][0]}),/^(?:and|but|so)$/.test(i)){let e=i===`and`?`Moreover / In addition`:i===`but`?`However`:`Therefore / As a result`;n.push({type:`starter`,label:x.starter,tip:`书面语句首少用 ${r[0]}，可以换成 ${e}，或并入上一句。`,match:r[0]})}let s=e.match(/,\s+(it|this|they|he|she|we|i|there)\s+(is|are|was|were|has|have|had|can|will|would|should|does|do|did)\b/i);if(s){let t=e.slice(0,s.index).toLowerCase(),r=/\b(?:if|when|while|because|although|though|since|as|unless|whereas|after|before|once|which|that|where|who)\b/.test(t),i=/\b(?:is|are|was|were|has|have|had|can|will|would|should|may|might|must|does|do|did)\b/.test(t);!r&&i&&k(t).length>=3&&n.push({type:`splice`,label:x.splice,tip:`逗号前后都是完整的句子，要用句号、分号，或加 and / but / because 这类连接词。`,match:s[0].replace(/^,\s*/,``)})}for(let[t,r]of[[/\b(people|children|they|we|these|those|students|governments|countries)\s+(is|was|has|does)\b/i,`复数主语`],[/\b(he|she|it|this)\s+(are|were|have|do|don't)\b/i,`单数主语`]]){let i=e.match(t);if(i&&!O.test(e.slice(0,i.index))){n.push({type:`agreement`,label:x.agreement,tip:`${r}“${i[1]}”和动词“${i[2]}”不一致，检查动词单复数。`,match:i[0]});break}}let c=[...e.matchAll(/\b(a|an)\s+([a-z]+)/gi)];for(let e of c){let[t,r,i]=e,a=/^[aeiou]/i.test(i)&&!D.test(i)||E.test(i);if(r.toLowerCase()===`a`&&a){n.push({type:`article`,label:x.article,tip:`元音音素前用 an：${t} → an ${i}`,match:t});break}if(r.toLowerCase()===`an`&&!a&&!/^[aeiou]/i.test(i)){n.push({type:`article`,label:x.article,tip:`辅音音素前用 a：${t} → a ${i}`,match:t});break}}let l=new Map;for(let e of r){let t=e.toLowerCase();t.length>=5&&!T.has(t)&&l.set(t,(l.get(t)??0)+1)}let u=[...l.entries()].find(([,e])=>e>=2);return u&&n.push({type:`repeat`,label:x.repeat,tip:`“${u[0]}”在这句用了 ${u[1]} 次，换个同义词或用代词指代。`,match:u[0]}),t===`task1`&&/\bI\b|\b[Mm]y\b|\bme\b/.test(e)&&n.push({type:`first-person`,label:x[`first-person`],tip:`小作文客观描述图表，不写个人观点，避免 I / my。`}),n}function A(e,t=`task2`){let n=[],r={},i=0,a=0;for(let o of e.split(/\n\s*\n|\n/).map(e=>e.trim()).filter(Boolean)){let e=[];for(let n of b(o)){let o=de(n,t);i++,o.length&&a++;for(let e of o)r[e.type]=(r[e.type]??0)+1;e.push({text:n,index:i,issues:o})}e.length&&n.push(e)}return{paragraphs:n,flagged:a,total:i,counts:r}}var j={class:`mb-6 card p-5`,"data-sentence-check":``},M={class:`mb-3 flex flex-wrap items-baseline justify-between gap-2`},N={class:`text-sm text-gray-500 dark:text-gray-400`,"data-sentence-summary":``},P={key:0,class:`mb-4 flex flex-wrap gap-1.5`},fe={class:`text-sm text-gray-800 leading-7 space-y-3 dark:text-gray-200`},pe=[`title`,`onClick`],F={class:`ml-0.5 text-[10px] text-amber-700 font-bold dark:text-amber-300`},I={key:1},L={key:1,class:`mt-5 border-t border-gray-100 pt-4 space-y-3 dark:border-gray-700/60`},me=[`id`],he={class:`mb-1.5 text-gray-500 dark:text-gray-400`},ge={class:`mr-1 text-amber-700 font-bold dark:text-amber-300`},_e={class:`italic`},R={class:`space-y-1`},z={class:`shrink-0 rounded bg-amber-100 px-1.5 text-xs text-amber-800 leading-5 dark:bg-amber-500/20 dark:text-amber-200`},B={class:`text-gray-700 dark:text-gray-300`},V={key:2,class:`mt-4 text-sm text-emerald-600 dark:text-emerald-400`},H=ce(s({__name:`SentenceCheck`,props:{essay:{},task:{}},setup(t){let r=t,s=u(()=>A(r.essay,r.task)),h=u(()=>s.value.paragraphs.flat().filter(e=>e.issues.length)),g=u(()=>Object.entries(s.value.counts)),_=i(null);function ee(e){_.value=e,document.getElementById(`sc-item-${e}`)?.scrollIntoView({behavior:`smooth`,block:`nearest`})}return(t,r)=>(e(),m(`section`,j,[p(`div`,M,[r[1]||=p(`h4`,{class:`text-base text-gray-900 font-semibold dark:text-white`},[p(`i`,{class:`i-ph-list-magnifying-glass-duotone mr-1 inline-block align-[-2px] text-primary-500`,"aria-hidden":`true`}),d(`逐句检查 `),p(`span`,{class:`ml-1 text-xs text-gray-400 font-normal`},`不需要 AI 密钥`)],-1),p(`span`,N,[d(` 共 `+o(s.value.total)+` 句，`,1),p(`b`,{class:l(s.value.flagged?`text-amber-600 dark:text-amber-400`:`text-emerald-600 dark:text-emerald-400`)},o(s.value.flagged),3),r[0]||=d(` 句可以改进 `,-1)])]),g.value.length?(e(),m(`div`,P,[(e(!0),m(f,null,n(g.value,([t,n])=>(e(),m(`span`,{key:t,class:`rounded-full bg-amber-50 px-2 py-0.5 text-xs text-amber-800 dark:bg-amber-500/15 dark:text-amber-200`},o(a(x)[t])+` `+o(n),1))),128))])):c(``,!0),p(`div`,fe,[(e(!0),m(f,null,n(s.value.paragraphs,(t,i)=>(e(),m(`p`,{key:i},[(e(!0),m(f,null,n(t,t=>(e(),m(f,{key:t.index},[t.issues.length?(e(),m(`button`,{key:0,type:`button`,class:l([`sc-flag`,{"sc-active":_.value===t.index}]),title:t.issues.map(e=>e.label).join(`、`),onClick:e=>ee(t.index)},[d(o(t.text),1),p(`sup`,F,o(t.index),1)],10,pe)):(e(),m(`span`,I,o(t.text),1)),r[2]||=d(o(` `),-1)],64))),128))]))),128))]),h.value.length?(e(),m(`ol`,L,[(e(!0),m(f,null,n(h.value,t=>(e(),m(`li`,{id:`sc-item-${t.index}`,key:t.index,class:l([`rounded-lg p-3 text-sm transition`,_.value===t.index?`bg-amber-50 dark:bg-amber-500/10`:`bg-gray-50/70 dark:bg-gray-900/30`]),"data-sentence-item":``},[p(`p`,he,[p(`span`,ge,`第 `+o(t.index)+` 句`,1),p(`span`,_e,o(t.text.length>120?`${t.text.slice(0,120)}…`:t.text),1)]),p(`ul`,R,[(e(!0),m(f,null,n(t.issues,(t,n)=>(e(),m(`li`,{key:n,class:`flex items-start gap-2`},[p(`span`,z,o(t.label),1),p(`span`,B,o(t.tip),1)]))),128))])],10,me))),128))])):(e(),m(`p`,V,` 没发现常见的句子问题 👍 `)),r[3]||=p(`p`,{class:`mt-4 text-xs text-gray-400`},` 按规则检查缩写、口语词、逗号连句、主谓一致、冠词、句子长度等常见问题，可能漏报或误报，不是评分；需要逐句改写可以用下面的 AI 批改。 `,-1)]))}}),[[`__scopeId`,`data-v-e63d1328`]]);function U(e){let{task:n,essayKey:a,timeLimit:o,findPrompt:s}=e,c=i(`home`),l=i([]);function d(){l.value=Object.values(h(a,te().currentUser.value)).sort((e,t)=>t.createdAt-e.createdAt)}d();let f=i(!1),{currentUser:p}=te();t(p,()=>{d(),I()});function m(e){if(!_(a,String(e.id),e,p.value))return!1;d();for(let e of l.value.slice(50))_(a,String(e.id),void 0,p.value);return d(),!0}function ce(e){_(a,String(e),void 0,p.value),d()}let b=i(null),x=i(``),S=i(o),C=i(!1),w=i(!1),T=i(!1),E=i(!1),D=null,O=0,k=u(()=>x.value.trim().split(/\s+/).filter(Boolean).length),de=u(()=>{let e=Math.max(0,S.value);return`${`${Math.floor(e/60)}`.padStart(2,`0`)}:${`${e%60}`.padStart(2,`0`)}`}),A={get:e=>y.get(JSON.stringify([n,e])),set:(e,t)=>y.set(JSON.stringify([n,e]),t),delete:e=>y.delete(JSON.stringify([n,e]))},j=p.value,M=null,N=i(v(n,j));function P(){if(c.value!==`write`||!b.value)return!0;let e=x.value.trim()?re(n,j,{promptId:b.value.id,text:x.value,secondsLeft:S.value,overtime:E.value}):(le(n,j,b.value.id),!0);return e&&A.delete(j),N.value=v(n,j),e}let fe=ee(P),pe=ne(d);function F(){document.visibilityState===`hidden`&&P()}window.addEventListener(`pagehide`,P),document.addEventListener(`visibilitychange`,F),ae(()=>P()),t(x,()=>{c.value===`write`&&(M&&clearTimeout(M),M=setTimeout(P,2e3))}),r(()=>{fe(),pe(),window.removeEventListener(`pagehide`,P),document.removeEventListener(`visibilitychange`,F),D&&clearInterval(D),M&&clearTimeout(M),!P()&&b.value&&A.set(j,{promptId:b.value.id,text:x.value,secondsLeft:S.value,overtime:E.value})});function I(t=!1){!P()&&b.value&&A.set(j,{promptId:b.value.id,text:x.value,secondsLeft:S.value,overtime:E.value}),M&&clearTimeout(M),M=null,D&&clearInterval(D),D=null,C.value=!1,j=p.value;try{N.value=v(n,j);let r=t?e.resumeSelection():void 0,i=r&&g(j)+r.draft,a=ue(n,j,r?.prompt,i);f.value=!!r&&!a;let l=r?a:A.get(j)??a;if(l){let e=s(l.promptId);if(l.text&&e){b.value=e,x.value=l.text;let t=typeof l.secondsLeft==`number`&&Number.isFinite(l.secondsLeft)?l.secondsLeft:o;S.value=Math.min(Math.max(0,t),o),T.value=S.value<=0,E.value=!!l.overtime,w.value=S.value<o||!!l.overtime,c.value=`write`;return}}}catch{}b.value=null,x.value=``,S.value=o,E.value=!1,T.value=!1,c.value=`home`}I(!0),t(e.resumeSelection,e=>{if(!e)return;let t=g(j)+e.draft,r=v(n,j).find(n=>n.promptId===e.prompt&&n.versionId===t);f.value=!r,r&&J(r.promptId,r.versionId)});function L(e,t){if(!P())return;let r=ue(n,j,e.id,t);b.value=e,x.value=r?.text??``,S.value=r?.secondsLeft??o,T.value=S.value<=0,E.value=!!r?.overtime,w.value=S.value<o||!!r?.overtime,C.value=!1,D&&clearInterval(D),c.value=`write`}function me(){E.value=!0,C.value=!1,D&&clearInterval(D),P()}function he(){T.value||E.value||(C.value?(C.value=!1,O&&(S.value=Math.max(0,Math.ceil((O-Date.now())/1e3))),O=0,D&&clearInterval(D)):(C.value=!0,w.value=!0,O=Date.now()+S.value*1e3,D=setInterval(()=>{S.value=Math.max(0,Math.ceil((O-Date.now())/1e3)),S.value<=0&&(S.value=0,T.value=!0,C.value=!1,O=0,D&&clearInterval(D))},1e3)))}function ge(){D&&clearInterval(D),C.value=!1,w.value=!1,E.value=!1,T.value=!1,S.value=o}function _e(){P()&&(D&&clearInterval(D),C.value=!1,c.value=`home`,d())}let R=i(null),z=i(null),B=i(``),V=i(0),H=i(!0),U=i(``),W=null;function G(e){W??={owner:j,record:e,draft:ie(n,j,e.promptId)},m(e)?(W.draft&&le(n,W.owner,e.promptId,W.draft),W=null,U.value=``,N.value=v(n,j)):U.value=`作文存档失败，原文仍保留在草稿中。请重试保存或复制原文后再离开。`}function ve(){W?.owner===p.value&&G(W.record)}function K(){k.value<50?se(e.messages.tooFew):k.value<e.minWords?oe(e.messages.confirm(k.value),{confirmText:`提交`}).then(e=>{e&&q()}):q()}function q(){D&&clearInterval(D),C.value=!1,V.value=o-S.value,H.value=w.value,R.value=e.analyze(x.value),z.value=b.value,B.value=b.value?e.questionOf(b.value):``,P()&&(c.value=`result`,b.value&&R.value&&(W=null,G({id:`${Date.now()}-${crypto.randomUUID()}`,promptId:b.value.id,promptTitleCn:e.titleCnOf(b.value),text:x.value,...e.recordFields(R.value),secondsUsed:V.value,timed:w.value,overtime:E.value,createdAt:Date.now()})))}function ye(t){let n=s(t.promptId);z.value=n,B.value=n?e.questionOf(n):t.promptTitleCn,x.value=t.text,R.value=e.analyze(t.text),V.value=t.secondsUsed,H.value=t.timed!==!1,E.value=!!t.overtime,c.value=`result`}function J(e,t){let n=s(e);n&&L(n,t)}return{view:c,history:l,resumeError:f,removeEssay:ce,prompt:b,essayText:x,secondsLeft:S,timerOn:C,timerStarted:w,timeUp:T,overtime:E,wordCount:k,timeText:de,drafts:N,saveDraftNow:P,startWrite:L,continueOvertime:me,toggleTimer:he,resetTimer:ge,backHome:_e,result:R,resultPrompt:z,resultQuestion:B,secondsUsed:V,secondsTimed:H,archiveError:U,retryArchive:ve,submitEssay:K,reviewEssay:ye,resumeDraft:J}}function W(e){let t=new Date(e);return`${t.getMonth()+1}/${t.getDate()} ${`${t.getHours()}`.padStart(2,`0`)}:${`${t.getMinutes()}`.padStart(2,`0`)}`}function G(e){return`${Math.floor(e/60)}分${e%60}秒`}var ve=[{id:`c21-t1-task1`,book:`剑21`,testLabel:`Test 1`,task:1,promptEn:`You should spend about 20 minutes on this task.

The graph below gives information about the number of jobs in four sectors of the economy in the US between 1960 and 2020.

Summarise the information by selecting and reporting the main features, and make comparisons where relevant.

Write at least 150 words.`,promptCn:`折线图：1960–2020年美国四个经济部门的就业人数`,image:`writing/c21-t1-task1.png`},{id:`c21-t1-task2`,book:`剑21`,testLabel:`Test 1`,task:2,promptEn:`You should spend about 40 minutes on this task.

Write about the following topic:

The best way to provide enough homes in large cities is to build tall apartment blocks.

To what extent do you agree or disagree with this statement?

Give reasons for your answer and include any relevant examples from your own knowledge or experience.

Write at least 250 words.`,promptCn:`大城市建高层公寓是否是解决住房问题的最佳方式`},{id:`c21-t2-task1`,book:`剑21`,testLabel:`Test 2`,task:1,promptEn:`You should spend about 20 minutes on this task.

The plans below show a college café before it was redesigned and how it looks now.

Summarise the information by selecting and reporting the main features, and make comparisons where relevant.

Write at least 150 words.`,promptCn:`平面图对比：大学咖啡馆重新设计前后的变化`,image:`writing/c21-t2-task1.png`},{id:`c21-t2-task2`,book:`剑21`,testLabel:`Test 2`,task:2,promptEn:`You should spend about 40 minutes on this task.

Write about the following topic:

Some people say that in the digital age, theatres and cinemas are no longer important as people can watch all the entertainment they want online. Others argue that theatres and cinemas are still important both economically and culturally.

Discuss both these views and give your own opinion.

Give reasons for your answer and include any relevant examples from your own knowledge or experience.

Write at least 250 words.`,promptCn:`数字时代剧院和电影院是否仍重要：讨论双方观点`},{id:`c21-t3-task1`,book:`剑21`,testLabel:`Test 3`,task:1,promptEn:`You should spend about 20 minutes on this task.

The diagram below shows how one type of desert, known as a rain-shadow desert, is formed.

Summarise the information by selecting and reporting the main features, and make comparisons where relevant.

Write at least 150 words.`,promptCn:`流程图：雨影沙漠的形成过程`,image:`writing/c21-t3-task1.png`},{id:`c21-t3-task2`,book:`剑21`,testLabel:`Test 3`,task:2,promptEn:`You should spend about 40 minutes on this task.

Write about the following topic:

All university undergraduate courses should include a period of time spent studying abroad or doing a work placement.

Do you think the advantages of this would outweigh the disadvantages?

Give reasons for your answer and include any relevant examples from your own knowledge or experience.

Write at least 250 words.`,promptCn:`大学本科课程是否应包含留学或实习：利弊权衡`},{id:`c21-t4-task1`,book:`剑21`,testLabel:`Test 4`,task:1,promptEn:`You should spend about 20 minutes on this task.

The chart and table below show the results of a survey of library users at a university.

Summarise the information by selecting and reporting the main features, and make comparisons where relevant.

Write at least 150 words.`,promptCn:`饼图+表格：大学图书馆用户构成与满意度调查`,image:`writing/c21-t4-task1.png`},{id:`c21-t4-task2`,book:`剑21`,testLabel:`Test 4`,task:2,promptEn:`You should spend about 40 minutes on this task.

Write about the following topic:

Some people argue that primary schools focus too much on formal learning.

To what extent do you agree with this opinion?

How important do you think it is for children to play as well as learn in the primary school classroom?

Give reasons for your answer and include any relevant examples from your own knowledge or experience.

Write at least 250 words.`,promptCn:`小学是否过于注重正式学习、玩耍与学习哪个更重要`},{id:`c20-t1-task1`,book:`剑20`,testLabel:`Test 1`,task:1,promptEn:`You should spend about 20 minutes on this task.
The first table below shows changes in the total population of New York City from 1800 to 2000. The second and third tables show changes in the population of the five districts of the city (Manhattan, Brooklyn, Bronx, Queens, Staten Island) over the same period.
Summarise the information by selecting and reporting the main features, and make comparisons where relevant.
Write at least 150 words.`,promptCn:`表格：1800–2000 年纽约市总人口及曼哈顿与其他四区人口变化`,image:`writing/c20-t1-task1.png`},{id:`c20-t1-task2`,book:`剑20`,testLabel:`Test 1`,task:2,promptEn:`You should spend about 40 minutes on this task.
Write about the following topic:
Access to clean water is a basic human right. Therefore, every home should have a water supply that is provided free of charge.
Do you agree or disagree?
Give reasons for your answer and include any relevant examples from your own knowledge or experience.
Write at least 250 words.`,promptCn:`是否同意：清洁水是基本人权，每家应免费供水`},{id:`c20-t2-task1`,book:`剑20`,testLabel:`Test 2`,task:1,promptEn:`You should spend about 20 minutes on this task.
The plans below show the site of a farm in 1950 and the same site today.
Summarise the information by selecting and reporting the main features, and make comparisons where relevant.
Write at least 150 words.`,promptCn:`地图：1950 年与现在的 Beechwood 农场变迁对比`,image:`writing/c20-t2-task1.png`},{id:`c20-t2-task2`,book:`剑20`,testLabel:`Test 2`,task:2,promptEn:`You should spend about 40 minutes on this task.
Write about the following topic:
In many countries, primary and secondary schools close for two months or more in the summer holidays.
What is the value of long school holidays?
What are the arguments in favour of shorter school holidays?
Give reasons for your answer and include any relevant examples from your own knowledge or experience.
Write at least 250 words.`,promptCn:`暑假长短之争：长假期的价值 vs 支持缩短假期的论据`},{id:`c20-t3-task1`,book:`剑20`,testLabel:`Test 3`,task:1,promptEn:`You should spend about 20 minutes on this task.
The charts below give information about a public library in a town called Little Chalfont.
Summarise the information by selecting and reporting the main features, and make comparisons where relevant.
Write at least 150 words`,promptCn:`饼图+表格+柱状图：Little Chalfont 公共图书馆会员与借阅情况`,image:`writing/c20-t3-task1.png`},{id:`c20-t3-task2`,book:`剑20`,testLabel:`Test 3`,task:2,promptEn:`You should spend about 40 minutes on this task.
Write about the following topic:
Some people have decided to reduce the number of times they fly every year or to stop flying altogether.
Do you think the environmental benefits of this development outweigh the disadvantages for individuals and businesses?
Give reasons for your answer and include any relevant examples from your own knowledge or experience.
Write at least 250 words.`,promptCn:`减少乘机：环保收益是否超过对个人和企业的弊端`},{id:`c20-t4-task1`,book:`剑20`,testLabel:`Test 4`,task:1,promptEn:`You should spend about 20 minutes on this task.
The diagram below shows how fabric is manufactured from bamboo.
Summarise the information by selecting and reporting the main features, and make comparisons where relevant.
Write at least 150 words.`,promptCn:`流程图：竹子制成布料的 9 个步骤`,image:`writing/c20-t4-task1.png`},{id:`c20-t4-task2`,book:`剑20`,testLabel:`Test 4`,task:2,promptEn:`You should spend about 40 minutes on this task.
Write about the following topic:
Many aspects of the way people dress today are influenced by global fashion trends.
How has global fashion become such a strong influence on people's lives? Do you think this is a positive or negative development?
Give reasons for your answer and include any relevant examples from your own knowledge or experience.
Write at least 250 words.`,promptCn:`全球时尚潮流对穿着的影响：原因及利弊`},{id:`c19-t1-task1`,book:`剑19`,testLabel:`Test 1`,task:1,promptEn:`You should spend about 20 minutes on this task.

The graph below gives information on the numbers of participants for different activities at one social centre in Melbourne, Australia for the period 2000 to 2020.

Summarise the information by selecting and reporting the main features, and make comparisons where relevant.

Write at least 150 words.`,promptCn:`折线图：墨尔本某社交中心2000–2020年各项活动参与人数`,image:`writing/c19-t1-task1.png`},{id:`c19-t1-task2`,book:`剑19`,testLabel:`Test 1`,task:2,promptEn:`You should spend about 40 minutes on this task.

Write about the following topic:

Some people think that competition at work, at school and in daily life is a good thing. Others believe that we should try to cooperate more, rather than competing against each other.

Discuss both these views and give your own opinion.

Give reasons for your answer and include any relevant examples from your own knowledge or experience.

Write at least 250 words.`,promptCn:`竞争与合作：讨论双方观点并给出自己的看法`},{id:`c19-t2-task1`,book:`剑19`,testLabel:`Test 2`,task:1,promptEn:`You should spend about 20 minutes on this task.

The plans below show a harbour in 2000 and how it looks today.

Summarise the information by selecting and reporting the main features, and make comparisons where relevant.

Write at least 150 words.`,promptCn:`地图对比：Porth Harbour 2000年与现在的变化`,image:`writing/c19-t2-task1.png`},{id:`c19-t2-task2`,book:`剑19`,testLabel:`Test 2`,task:2,promptEn:`You should spend about 40 minutes on this task.

Write about the following topic:

The working week should be shorter and workers should have a longer weekend.

Do you agree or disagree?

Give reasons for your answer and include any relevant examples from your own knowledge or experience.

Write at least 250 words.`,promptCn:`是否赞成缩短工作周、延长周末`},{id:`c19-t3-task1`,book:`剑19`,testLabel:`Test 3`,task:1,promptEn:`You should spend about 20 minutes on this task.

The diagram below shows how a biofuel called ethanol is produced.

Summarise the information by selecting and reporting the main features, and make comparisons where relevant.

Write at least 150 words.`,promptCn:`流程图：生物燃料乙醇的生产过程`,image:`writing/c19-t3-task1.png`},{id:`c19-t3-task2`,book:`剑19`,testLabel:`Test 3`,task:2,promptEn:`You should spend about 40 minutes on this task.

Write about the following topic:

It is important for everyone, including young people, to save money for their future.

To what extent do you agree or disagree with this statement?

Give reasons for your answer and include any relevant examples from your own knowledge or experience.

Write at least 250 words.`,promptCn:`存钱的重要性：你在多大程度上同意`},{id:`c19-t4-task1`,book:`剑19`,testLabel:`Test 4`,task:1,promptEn:`You should spend about 20 minutes on this task.

The charts below give information on the location and types of dance classes young people in a town in Australia are currently attending.

Summarise the information by selecting and reporting the main features, and make comparisons where relevant.

Write at least 150 words.`,promptCn:`饼图+条形图：澳洲某镇年轻人舞蹈课的地点与类型`,image:`writing/c19-t4-task1.png`},{id:`c19-t4-task2`,book:`剑19`,testLabel:`Test 4`,task:2,promptEn:`You should spend about 40 minutes on this task.

Write about the following topic:

In many countries nowadays, consumers can go to a supermarket and buy food produced all over the world.

Do you think this is a positive or negative development?

Give reasons for your answer and include any relevant examples from your own knowledge or experience.

Write at least 250 words.`,promptCn:`全球食品贸易：是积极还是消极的发展`},{id:`c18-t1-task1`,book:`剑18`,testLabel:`Test 1`,task:1,promptEn:`You should spend about 20 minutes on this task.

The graph below gives information about the percentage of the population in four Asian countries living in cities from 1970 to 2020, with predictions for 2030 and 2040.

Summarise the information by selecting and reporting the main features, and make comparisons where relevant.

Write at least 150 words.`,promptCn:`折线图：四个亚洲国家城市人口占比（1970–2040，含预测）`,image:`writing/c18-t1-task1.png`},{id:`c18-t1-task2`,book:`剑18`,testLabel:`Test 1`,task:2,promptEn:`You should spend about 40 minutes on this task.

Write about the following topic:

The most important aim of science should be to improve people's lives.

To what extent do you agree or disagree with this statement?

Give reasons for your answer and include any relevant examples from your own knowledge or experience.

Write at least 250 words.`,promptCn:`大作文：科学最重要的目标是否应是改善人们的生活`},{id:`c18-t2-task1`,book:`剑18`,testLabel:`Test 2`,task:1,promptEn:`You should spend about 20 minutes on this task.

The chart below shows the number of households in the US by their annual income in 2007, 2011 and 2015.

Summarise the information by selecting and reporting the main features, and make comparisons where relevant.

Write at least 150 words.`,promptCn:`柱状图：美国家庭按年收入的户数分布（2007/2011/2015）`,image:`writing/c18-t2-task1.png`},{id:`c18-t2-task2`,book:`剑18`,testLabel:`Test 2`,task:2,promptEn:`You should spend about 40 minutes on this task.

Write about the following topic:

Some university students want to learn about other subjects in addition to their main subjects. Others believe it is more important to give all their time and attention to studying for a qualification.

Discuss both these views and give your own opinion.

Give reasons for your answer and include any relevant examples from your own knowledge or experience.

Write at least 250 words.`,promptCn:`大作文：大学生是否该学习主修专业之外的科目`},{id:`c18-t3-task1`,book:`剑18`,testLabel:`Test 3`,task:1,promptEn:`You should spend about 20 minutes on this task.

The diagram below shows the floor plan of a public library 20 years ago and how it looks now.

Summarise the information by selecting and reporting the main features, and make comparisons where relevant.

Write at least 150 words.`,promptCn:`平面图：公共图书馆20年前与现在的布局对比`,image:`writing/c18-t3-task1.png`},{id:`c18-t3-task2`,book:`剑18`,testLabel:`Test 3`,task:2,promptEn:`You should spend about 40 minutes on this task.

Write about the following topic:

In many countries around the world, rural people are moving to cities, so the population in the countryside is decreasing.

Do you think this is a positive or a negative development?

Give reasons for your answer and include any relevant examples from your own knowledge or experience.

Write at least 250 words.`,promptCn:`大作文：农村人口流入城市是积极还是消极的发展`},{id:`c18-t4-task1`,book:`剑18`,testLabel:`Test 4`,task:1,promptEn:`You should spend about 20 minutes on this task.

The graph below shows the average monthly change in the prices of three metals during 2014.

Summarise the information by selecting and reporting the main features, and make comparisons where relevant.

Write at least 150 words.`,promptCn:`折线图：铜镍锌三种金属2014年月均价格变化`,image:`writing/c18-t4-task1.png`},{id:`c18-t4-task2`,book:`剑18`,testLabel:`Test 4`,task:2,promptEn:`You should spend about 40 minutes on this task.

Write about the following topic:

In many countries, people are now living longer than ever before. Some people say an ageing population creates problems for governments. Other people think there are benefits if society has more elderly people.

To what extent do the advantages of having an ageing population outweigh the disadvantages?

Give reasons for your answer and include any relevant examples from your own knowledge or experience.

Write at least 250 words.`,promptCn:`大作文：人口老龄化的利是否大于弊`}],K={ta:{label:`Task Achievement`,labelCn:`任务完成度`},cc:{label:`Coherence & Cohesion`,labelCn:`连贯与衔接`},lr:{label:`Lexical Resource`,labelCn:`词汇资源`},gra:{label:`Grammatical Range & Accuracy`,labelCn:`语法多样性与准确性`}};function q(e){return e.toLowerCase().match(/[a-z]+(?:'[a-z]+)?/g)||[]}function ye(e){let t=e.split(/\n\s*\n/).map(e=>e.trim()).filter(e=>e.length>0);if(t.length>1)return t;let n=e.split(/\n/).map(e=>e.trim()).filter(e=>e.length>0);return n.length>1?n:[e.trim()]}function J(e,t){let n=0;for(let r of t){let t=e.match(r);t&&(n+=t.length)}return n}function Y(e,t){return t.filter(t=>{let n=t.split(` `).map(e=>e.replace(/[.*+?^${}()|[\]\\]/g,`\\$&`)).join(`\\s+`);return RegExp(`\\b${n}\\b`,`i`).test(e)})}var be=[`overall`,`in general`,`generally speaking`,`generally,`,`it is clear that`,`it can be seen that`,`in summary`,`to sum up`,`the main trend`,`main trends`,`the most noticeable`,`striking feature`],xe=`however.moreover.furthermore.in addition.besides.in contrast.on the other hand.on the contrary.conversely.while.whereas.although.though.despite.in spite of.therefore.consequently.as a result.thus.hence.similarly.likewise.in comparison.compared to.compared with.in terms of.with regard to.regarding.for example.for instance.namely.in particular.particularly.overall.finally.firstly.secondly.subsequently.meanwhile.nevertheless.nonetheless.instead.alternatively.accordingly`.split(`.`),Se=`increase.increased.increases.increasing.decrease.decreased.decreases.decreasing.rise.rose.risen.rises.rising.fall.fell.fallen.falls.falling.grow.grew.grown.grows.growing.growth.decline.declined.declines.declining.drop.dropped.drops.dropping.surge.surged.soar.soared.plummet.plummeted.fluctuate.fluctuated.fluctuation.fluctuations.remain.remained.stable.stability.steady.peak.peaked.reach a peak.trough.dramatic.dramatically.sharp.sharply.steep.steeply.gradual.gradually.slight.slightly.marginal.marginally.significant.significantly.considerable.considerably.account for.accounts for.accounted for.comprise.comprises.comprised.constitute.constitutes.proportion.percentage.overtake.overtook.surpass`.split(`.`),Ce=[`although`,`though`,`while`,`whereas`,`because`,`which`,`who`,`whom`,`whose`,`if`,`unless`,`so that`],we=[`higher than`,`lower than`,`more than`,`less than`,`greater than`,`compared to`,`compared with`,`in comparison`,`in contrast`,`while`,`whereas`,`by contrast`,`similarly`,`twice as`];function Te(e,t){if(!e.startsWith(t))return!1;let n=e[t.length];return n===void 0||!/[a-z]/.test(n)}function Ee(e){return e.some(e=>{let t=e.toLowerCase().trim();return be.some(e=>Te(t,e))})}var De=/\b(am|is|are|was|were|be|been|being|has|have|had|will|would|can|could|may|might|must|shall|should|do|does|did)\b/,Oe=[`rose`,`fell`,`grew`,`went`,`came`,`saw`,`took`,`gave`,`became`,`stood`,`reached`,`remained`,`accounted`,`showed`,`recorded`],ke=RegExp(`\\b(is|are|was|were|be|been|being)\\s+(\\w+ed|taken|built|shown|given|made|found|written|spoken|chosen|broken|brought|bought|caught|taught|sold|sent|kept|held|seen|done|read)\\b`),X=`rise.rises.fall.falls.show.shows.increase.increases.decrease.decreases.grow.grows.change.changes.vary.varies.remain.remains.stay.stays.stand.stands.drop.drops.climb.climbs.decline.declines.fluctuate.fluctuates.reach.reaches.exceed.exceeds.surpass.surpasses.dominate.dominates.lead.leads.follow.follows.continue.continues.begin.begins.start.starts.end.ends`.split(`.`),Ae=new Set(`a.an.the.in.on.at.to.of.for.from.with.by.despite.after.before.during.over.under.sharp.sharply.dramatic.dramatically.slight.slightly.gradual.gradually.significant.significantly.steep.steeply.considerable.considerably.marginal.marginally.rapid.rapidly.substantial.modest.marked.noticeable.strong.weak.large.small`.split(`.`));function je(e){return e.toLowerCase().match(/[a-z]+(?:'[a-z]+)?/g)||[]}function Z(e){return De.test(` ${e} `)||/\w+ed$/.test(e)||Oe.includes(e)?!0:X.includes(e)}function Me(e){let t=` ${e.toLowerCase()} `;if(De.test(t)||/\b\w+ed\b/.test(t)||Oe.some(e=>t.includes(` ${e} `)))return!0;let n=je(e);return n.some((e,t)=>t>0&&X.includes(e)&&!Ae.has(n[t-1]))}var Ne=new Set([`percentage`,`percentages`,`share`,`shares`,`proportion`,`proportions`,`rate`,`rates`,`ratio`,`ratios`,`fraction`,`fractions`,`whole`,`level`,`levels`,`amount`,`amounts`,`number`,`numbers`,`total`,`totals`,`figure`,`figures`]),Pe=new Set([`act`,`acted`,`acting`,`acts`,`serve`,`served`,`serves`,`serving`,`volunteer`,`volunteered`,`volunteering`,`volunteers`,`work`,`worked`,`working`,`works`]),Fe=new Set([`a`,`an`,`the`,`this`,`that`,`these`,`those`,`its`,`their`,`our`,`your`,`his`,`her`,`my`]);function Ie(e){let t=e.toLowerCase().match(/[a-z]+(?:'[a-z]+)?|[,;:]/g)||[],n=new Set([`in`,`on`,`at`,`to`,`of`,`for`,`from`,`with`,`by`]),r=(e,r,i=null)=>{if(r&&e+1<t.length&&Z(t[e+1]))return!0;for(let r=1;r<=12;r++){let a=e+r;if(a>=t.length||[`,`,`;`,`:`].includes(t[a]))return!1;if(i&&[`and`,`but`,`or`].includes(t[a])){if(i===`role`)return!1;let e=a+1,n=!1,r=!1;for(;e<t.length&&e<=a+6&&![`,`,`;`,`:`].includes(t[e]);){if(Fe.has(t[e]))n=!0;else if(n&&Z(t[e])){r=!0;break}e++}if(n&&r)continue;let o=a-1;if(o>=2&&t[o-1]===`of`?o-=2:o>=3&&Fe.has(t[o-1])&&t[o-2]===`of`&&(o-=3),Ne.has(t[o]))return!1;continue}if(!Z(t[a]))continue;let o=t.slice(e+1,a);if(!(n.has(o[0])||o.length>0&&Ae.has(o.at(-1)))&&!(X.includes(t[a])&&o.length===0))return!0}return!1};for(let e=0;e<t.length;e++){let i=t[e];if(i===`that`){if(e===0)continue;if(r(e,!0))return!0}else if(i===`when`||i===`where`){if(e+1<t.length&&n.has(t[e+1]))continue;if(r(e,!1))return!0}else if(i===`as`){if(t[e+1]===`a`&&t[e+2]===`result`||e+1<t.length&&n.has(t[e+1]))continue;let i=t[e+1+ +!![`a`,`an`,`the`].includes(t[e+1])],a=Ne.has(i),o=Pe.has(t[e-1])&&[`a`,`an`].includes(t[e+1]);if(r(e,!1,o?`role`:a?`measure`:null))return!0}}return!1}function Le(e){let t=e.split(`,`);for(let e=0;e<t.length-1;e++){let n=t.slice(0,e+1).join(`,`),r=t.slice(e+1).join(`,`);if(n.trim().split(/\s+/).length>=3&&r.trim().split(/\s+/).length>=3&&Me(n)&&Me(r))return!0}return!1}function Q(e){return Math.round(e*2)/2}function $(e,t,n){return Math.min(n,Math.max(t,e))}function Re(e){let t=q(e),n=e.trim()?e.trim().split(/\s+/).filter(Boolean).length:0,r=b(e),i=ye(e),a=e.toLowerCase(),o=new Set(t),s=Y(e,xe),c=Y(e,Se),l=Ee(i),u=(e.match(/\d[\d,.]*\s*(%|percent|million|billion|thousand)/gi)||[]).length+(e.match(/\b\d+\s*(in \d{4}|from \d{4}|to \d{4}|by \d{4})/gi)||[]).length,d=Y(e,we).length,f=0;for(let e of r){let t=` ${e.toLowerCase()} `,n=Ce.some(e=>t.includes(` ${e} `)),r=Ie(e),i=ke.test(t),a=Le(e);(n||r||i||a)&&f++}let p=r.length>0?t.length/r.length:0;return{words:n,sentences:r.length,paragraphs:i.length,avgSentenceLen:Math.round(p*10)/10,typeTokenRatio:t.length>0?Math.round(o.size/t.length*100)/100:0,linkingTotal:J(a,xe.map(e=>RegExp(`\\b${e.replace(/ /g,`\\s+`)}\\b`,`g`))),linkingUnique:s.length,trendWords:c.length,complexRatio:r.length>0?Math.round(f/r.length*100)/100:0,dataRefs:u,hasOverview:l,comparisons:d}}function ze(e){let t=6,n=[],r=[];return e.words<150?(t-=1.5,r.push(`词数只有 ${e.words}，不足 150 会被扣分（Task 1 要求至少 150 词）`)):(n.push(`词数 ${e.words}，达到 150 词要求`),e.words>220&&r.push(`词数偏多（>220），注意精简，避免堆砌细节冲淡重点`)),e.hasOverview?(t+=.5,n.push(`检测到 overview 概述段——这是 7 分以上的关键`)):(--t,r.push(`没有检测到 overview 概述段：用 Overall / In general 开头单独一段总结主要趋势（不要放数据），这是冲 7 分的硬性要求`)),e.dataRefs>=5?(t+=.5,n.push(`引用了 ${e.dataRefs} 处具体数据，支撑充分`)):e.dataRefs<=2&&(t-=.5,r.push(`数据引用太少，多用具体数字支撑关键特征（如 25%、3 million）`)),e.comparisons>=2?(t+=.25,n.push(`能做数据间的对比（comparative / while / whereas），符合 Task 1 要求`)):r.push(`多做对比：用 higher than / compared with / while / whereas 突出差异，这是考官看重的`),{key:`ta`,...K.ta,score:Q($(t,4,8.5)),strengths:n,improvements:r}}function Be(e){let t=6,n=[],r=[];return e.paragraphs>=4&&e.paragraphs<=5?(t+=.5,n.push(`${e.paragraphs} 段结构清晰（引言 + 概述 + 细节段是经典结构）`)):e.paragraphs<=2?(--t,r.push(`只有 ${e.paragraphs} 段：建议分成 4 段——改写引言、overview 概述、两个细节段`)):e.paragraphs>=7&&(t-=.5,r.push(`段落过多过碎，合并相关内容，保持 4 段左右`)),e.linkingUnique>=6?(t+=.5,n.push(`使用了 ${e.linkingUnique} 种衔接手段，比较灵活`)):e.linkingUnique<=2?(t-=.5,r.push(`衔接词太少太单一，多用 however / in contrast / while / whereas / furthermore 等连接逻辑`)):n.push(`使用了 ${e.linkingUnique} 种衔接手段`),e.linkingTotal>e.linkingUnique*3&&e.linkingTotal>6&&(t-=.25,r.push(`衔接词有堆砌嫌疑，注意自然融入，不要每句都用`)),{key:`cc`,...K.cc,score:Q($(t,4,8)),strengths:n,improvements:r}}function Ve(e,t){let n=6,r=[],i=[];e.typeTokenRatio>=.55?(n+=.5,r.push(`词汇多样性不错（TTR ${e.typeTokenRatio}），重复较少`)):e.typeTokenRatio<.42&&e.words>=100&&(n-=.5,i.push(`词汇重复较多（TTR ${e.typeTokenRatio}），多用同义替换（如 increase → rise / grow / climb）`)),e.trendWords>=8?(n+=.5,r.push(`趋势/程度词汇丰富（${e.trendWords} 个），如描述变化与程度的搭配`)):e.trendWords<=3&&(n-=.5,i.push(`趋势词汇太少：积累 rise / fall / fluctuate / remain stable / dramatic / marginal 等表达`));let a=new Map;for(let e of t)e.length>=5&&a.set(e,(a.get(e)||0)+1);let o=``,s=0;for(let[e,t]of a)t>s&&(s=t,o=e);return s>=8&&e.words>=120&&(n-=.25,i.push(`"${o}" 出现了 ${s} 次，找同义词替换，避免重复扣分`)),{key:`lr`,...K.lr,score:Q($(n,4,8)),strengths:r,improvements:i}}function He(e){let t=6,n=[],r=[];return e.complexRatio>=.4?(t+=.5,n.push(`复合句占比 ${Math.round(e.complexRatio*100)}%，句式有变化`)):e.complexRatio<.2&&(t-=.75,r.push(`几乎全是简单句：多用定语从句（which/who）、状语从句（while/although/because）和被动语态`)),e.avgSentenceLen>=12&&e.avgSentenceLen<=24?n.push(`平均句长 ${e.avgSentenceLen} 词，节奏合适`):e.avgSentenceLen<12&&e.sentences>=5?(t-=.5,r.push(`平均句长只有 ${e.avgSentenceLen} 词，句子偏短碎，尝试合并扩展`)):e.avgSentenceLen>28&&(t-=.25,r.push(`平均句长 ${e.avgSentenceLen} 词偏长，注意断句和标点，避免一逗到底`)),e.sentences<6&&e.words>=120&&(t-=.5,r.push(`句子数量太少，检查是否漏了句号或把多句写成了一句`)),{key:`gra`,...K.gra,score:Q($(t,4,8)),strengths:n,improvements:r}}function Ue(e){let t=e.trim(),n=Re(t),r=q(t),i=[ze(n),Be(n),Ve(n,r),He(n)];return{overall:Q(i.reduce((e,t)=>e+t.score,0)/i.length),criteria:i,stats:n}}var We=[{key:`ta`,title:`任务完成度 Task Achievement`,points:[`不少于 150 词（20 分钟）`,`必须有独立的 overview 段：总结主要趋势/差异/阶段，不放具体数据`,`筛选关键特征，用数据支撑，不要机械罗列所有数字`,`开头改写题目，不要照抄`]},{key:`cc`,title:`连贯与衔接 Coherence & Cohesion`,points:[`经典 4 段：改写引言 → overview → 细节段1 → 细节段2`,`衔接词灵活多样：however / in contrast / while / whereas / furthermore`,`逻辑递进清晰，代词指代明确`]},{key:`lr`,title:`词汇资源 Lexical Resource`,points:[`趋势词汇：rise / fall / fluctuate / remain stable / peak`,`程度副词：dramatically / slightly / marginally / considerably`,`多用同义替换，避免重复；注意拼写`]},{key:`gra`,title:`语法多样性与准确性 Grammatical Range & Accuracy`,points:[`长短句结合，多用复合句：定语从句、状语从句、宾语从句、被动语态`,`时态准确（多用过去时描述过去数据）`,`标点规范，避免中式逗号一逗到底`]}];export{W as a,H as c,ve as i,Re as n,G as o,Ue as r,U as s,We as t};