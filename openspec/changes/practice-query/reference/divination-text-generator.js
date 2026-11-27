/* Divination consultation text generator (no UI, no dependencies).
   Usage:
     const {description, question} = DivinationGenerator.generate();
     // Optional: generate({category: 'all', setting: 'mixed'})
   In Node.js:
     const {generate} = require('./divination-text-generator.js');
*/
(function (root) {
  'use strict';
  const P = (patterns, slots = {}) => ({ patterns, slots });
  const questionBank = {
    loveMarriage: { label: 'Love and marriage', templates: [
      P(['Will {person} marry {partner}?','Does {person} intend to marry {partner}?'], {person:['my brother','my sister','my daughter','my son','my friend','my former partner'],partner:['their present companion','the person they love','their intended spouse']}),
      P(['Will {person} return to me?','Will I hear from {person} again?','Will {person} renew our relationship?'],{person:['my former partner','an old lover','my estranged spouse']}),
      P(['Should I {action}?','Would it be wise to {action}?'],{action:['marry my present partner','propose marriage','end my engagement','seek a reconciliation','accept a proposal of marriage']}),
      P(['Is {person} sincere in their affection?','Can I trust {person} in matters of love?'],{person:['my suitor','my intended spouse','the person courting me','my present partner']})
    ]},
    friendship: { label: 'Friendship and reconciliation', templates: [
      P(['Will {person} forgive me?','Will {person} speak to me again?'],{person:['my old friend','my closest friend','my estranged companion','a former colleague']}),
      P(['Can my friendship with {person} be restored?','Should I renew my acquaintance with {person}?'],{person:['my old schoolfriend','a former friend','my neighbour','an estranged companion']}),
      P(['Is {person} a true friend?','Why has {person} withdrawn from me?'],{person:['my closest friend','my new acquaintance','a longtime companion']})
    ]},
    children: { label: 'Children and fertility', templates: [
      P(['Will I have {outcome}?','Will {person} have {outcome}?'],{person:['my sister','my daughter','my spouse','my friend'],outcome:['a child','another child','twins']}),
      P(['Will {person} flourish in the coming year?','Will {person} return to the family home?'],{person:['my youngest child','my eldest son','my daughter','my foster child']}),
      P(['Should I {action}?'],{action:['adopt a child','become a foster parent','have another child']})
    ]},
    family: { label: 'Family and kinship', templates: [
      P(['Will {relative} return home?','Will I hear from {relative} soon?','Will {relative} reconcile with the family?'],{relative:['my brother','my sister','my father','my mother','my adult child','my cousin']}),
      P(['Should I {action}?','Will {action} bring peace to the family?'],{action:['intervene in the family dispute','contact my estranged sibling','reopen discussion about the family home']}),
      P(['Will the disagreement between {people} be resolved?'],{people:['my parents','my two brothers','my children','my sister and her husband']})
    ]},
    lostObjects: { label: 'Lost objects', templates: [
      P(['Where is {object}?','Will {object} be found?','Is {object} still nearby?'],{object:['my lost ring','the missing key','my father’s watch','the silver goblet','a missing manuscript','the important letter','my passport','a family heirloom','the vanished painting','my missing wallet']}),
      P(['Who has {object}?','When will I recover {object}?'],{object:['my missing jewellery','the lost document','the antique brooch','my stolen bicycle','the missing coins']})
    ]},
    theft: { label: 'Theft and deception', templates: [
      P(['Who stole {object}?','Will {object} be recovered?','Was {object} taken by someone I know?'],{object:['my money','the silverware','the valuable necklace','the missing records','the painting','the cashbox']}),
      P(['Is {person} deceiving me?','Will {person} tell me the truth?'],{person:['my business partner','my neighbour','a former friend','my associate']}),
      P(['Who is responsible for {act}?'],{act:['the anonymous warning','the forged signature','the missing payment','the false accusation']})
    ]},
    missingPeople: { label: 'Missing and absent people', templates: [
      P(['Where is {person}?','Will {person} return?','Will I hear from {person}?','Is {person} safe?'],{person:['my missing brother','my absent daughter','the traveller','my old friend','the missing messenger','my estranged father']}),
      P(['When will {person} return home?'],{person:['my son','my travelling companion','my spouse','the absent worker']})
    ]},
    animals: { label: 'Animals and livestock', templates: [
      P(['Where is {animal}?','Will {animal} return?','Will {animal} be recovered?'],{animal:['my missing dog','the escaped horse','my cat','the lost sheepdog','the missing goat','the runaway pony']}),
      P(['Will {animal} recover?','Should I sell {animal}?'],{animal:['the injured mare','my ageing horse','the sick cow','my prized hound']}),
      P(['Will {event} prosper?'],{event:['the coming lambing season','the livestock sale','the new breeding venture']})
    ]},
    voyages: { label: 'Journeys and voyages', templates: [
      P(['Will {journey} be successful?','Should I undertake {journey}?','Will {journey} proceed as planned?'],{journey:['my journey overseas','the sea voyage','the expedition','my pilgrimage','the long journey home','the winter crossing']}),
      P(['Will {traveller} arrive safely?','When will {traveller} return?'],{traveller:['the merchant’s ship','the expected vessel','my travelling brother','the absent messenger','the expedition party']}),
      P(['Will I reach {destination}?'],{destination:['the distant city','my homeland','the port','my intended destination']})
    ]},
    migration: { label: 'Migration and relocation', templates: [
      P(['Should I move to {place}?','Will I settle successfully in {place}?'],{place:['another country','the capital','my home town','a distant city','the countryside','a coastal town']}),
      P(['Will {change} take place?'],{change:['my proposed relocation','my return home','the family’s move abroad','my transfer to another city']}),
      P(['Will I be granted {permission}?'],{permission:['the visa','permission to settle abroad','the residency application']})
    ]},
    work: { label: 'Work and advancement', templates: [
      P(['Will I obtain {position}?','Am I likely to be offered {position}?'],{position:['the vacant position','the promotion','the appointment','a permanent contract','the senior post','a new job']}),
      P(['Should I {action}?'],{action:['resign from my job','accept the promotion','change employers','apply for the managerial role','return to my former employer','retire this year']}),
      P(['Will my {thing} be secure?'],{thing:['employment','professional position','current contract']})
    ]},
    trades: { label: 'Trades and professions', templates: [
      P(['Will {venture} prosper?'],{venture:['my workshop','my apprenticeship','my practice','the new trade','the craft business']}),
      P(['Should I become {profession}?'],{profession:['a physician','a carpenter','a teacher','a barrister','a tradesperson','an artist']}),
      P(['Will I qualify as {profession}?'],{profession:['a physician','a solicitor','an architect','a master craftsperson','an engineer']}),
      P(['Will {person} complete their apprenticeship?'],{person:['my son','my daughter','my apprentice','my younger brother']})
    ]},
    commerce: { label: 'Business and commerce', templates: [
      P(['Will {venture} prosper?','Should I invest in {venture}?'],{venture:['the new shop','the trading venture','my business','the proposed partnership','the import venture','the market stall']}),
      P(['Will {party} honour the agreement?','Will {party} pay what is owed?'],{party:['the merchant','the purchaser','my partner','the contractor','the customer']}),
      P(['Should I {action}?'],{action:['sell the business','take on a partner','purchase the stock','enter the proposed partnership','extend credit to the buyer']})
    ]},
    money: { label: 'Money, debt and wealth', templates: [
      P(['Will I receive {money}?','When will I receive {money}?'],{money:['the expected payment','the money owed to me','my wages','the promised loan','the disputed sum']}),
      P(['Will {debtor} repay the debt?'],{debtor:['my friend','the merchant','my brother','the borrower','my former colleague']}),
      P(['Should I {action}?'],{action:['lend money to my relative','borrow the required sum','sell my investments','accept the proposed settlement','purchase the bonds']}),
      P(['Will my finances improve?','Will I be able to clear my debts?'])
    ]},
    property: { label: 'Property and land', templates: [
      P(['Will {property} be sold?','Should I buy {property}?','Will I obtain {property}?'],{property:['the house','the farm','the inherited cottage','the parcel of land','the old estate','the vacant shop']}),
      P(['Will the boundary dispute be settled?','Should I renovate the house?','Will the tenant leave?']),
      P(['Will I succeed in renting {property}?'],{property:['the flat','the workshop','the house','the commercial premises']})
    ]},
    inheritance: { label: 'Inheritance and wills', templates: [
      P(['Will I inherit {asset}?','Will {asset} pass to me?'],{asset:['the family house','my uncle’s estate','the farm','the jewellery','a share of the inheritance']}),
      P(['Will {matter} be resolved?','Will I prevail in {matter}?'],{matter:['the contested will','the inheritance dispute','the division of the estate']}),
      P(['Should I contest the will?','Will the executor distribute the estate soon?'])
    ]},
    law: { label: 'Legal disputes', templates: [
      P(['Will I win {case}?','Will {case} be settled?','Should I pursue {case}?'],{case:['the lawsuit','the appeal','the property case','the claim','the contractual dispute']}),
      P(['Will {person} prevail in court?'],{person:['my brother','my neighbour','my employer','the defendant','my business partner']}),
      P(['Will the judgement be reversed?','Will I receive a fair settlement?'])
    ]},
    rivals: { label: 'Enemies and rivals', templates: [
      P(['Will {person} prevail over me?','Can I overcome {person}?','Will {person} cease opposing me?'],{person:['my rival','my adversary','my neighbour','a political opponent','my competitor']}),
      P(['Who is {action}?'],{action:['speaking against me','obstructing my work','spreading the rumour','undermining my reputation']}),
      P(['Will the quarrel end?','Should I confront my opponent?'])
    ]},
    health: { label: 'Health and recovery', templates: [
      P(['Will {person} recover?','Will {person} regain their strength?'],{person:['my mother','my father','my partner','my child','my friend','my brother']}),
      P(['Will my present illness improve?','Will my health permit me to travel?','How long will the convalescence last?']),
      P(['Will {person} be well enough to return to work?'],{person:['my spouse','my sister','my father','my daughter']})
    ]},
    mortality: { label: 'Death and mortality', templates: [
      P(['Is {person} still alive?'],{person:['my long-absent father','the missing traveller','the lost sailor','my missing relative']}),
      P(['Will {person} survive the present danger?'],{person:['the captive','my absent brother','the injured traveller']}),
      P(['Will the circumstances of {event} become known?'],{event:['my uncle’s death','the traveller’s disappearance','the fatal accident']})
    ]},
    education: { label: 'Education and examinations', templates: [
      P(['Will I pass {exam}?'],{exam:['the examination','the final assessment','the entrance test','the qualifying examination']}),
      P(['Should I study {subject}?'],{subject:['medicine','law','history','theology','mathematics','a new language']}),
      P(['Will {person} obtain the scholarship?'],{person:['my daughter','my son','my student','my younger sister']}),
      P(['Will my research be completed?','Will my application for admission succeed?'])
    ]},
    reputation: { label: 'Reputation and honours', templates: [
      P(['Will I obtain {honour}?'],{honour:['the award','public recognition','the appointment','the title','the distinction']}),
      P(['Will my reputation be restored?','Will the accusation against me be withdrawn?','Will I be publicly vindicated?']),
      P(['Will {person} achieve public recognition?'],{person:['my son','my colleague','my partner','my friend']})
    ]},
    politics: { label: 'Politics and public affairs', templates: [
      P(['Will {measure} pass?','Will {measure} be defeated?'],{measure:['the proposed law','the council motion','the reform','the public measure']}),
      P(['Will {person} win the election?','Will {person} remain in office?'],{person:['the incumbent','the challenger','the mayor','the candidate I support']}),
      P(['Will {cause} succeed?'],{cause:['the petition','the campaign','the public appeal','the protest']})
    ]},
    war: { label: 'War and conflict', templates: [
      P(['Will {place} withstand the siege?','Will {place} fall?'],{place:['the city','the fortress','the garrison','the capital']}),
      P(['Will the army return victorious?','Will the campaign succeed?','Will peace be concluded?']),
      P(['Will {person} return from the conflict?'],{person:['my brother','my son','the commander','my husband','my friend']})
    ]},
    captivity: { label: 'Imprisonment and captivity', templates: [
      P(['Will {person} be released?','When will {person} return home?'],{person:['the prisoner','my imprisoned brother','the captive messenger','the detained sailor','my husband']}),
      P(['Will the captive escape?','Will the appeal for release succeed?','Will the sentence be reduced?'])
    ]},
    messages: { label: 'Letters and communications', templates: [
      P(['Will {message} arrive?','Was {message} genuine?'],{message:['the expected letter','the promised reply','the missing message','the important document']}),
      P(['When will {person} write to me?','Will {person} answer my message?'],{person:['my brother','my former partner','the merchant','my old friend']}),
      P(['Should I send the letter?','Will the invitation be accepted?'])
    ]},
    secrets: { label: 'Secrets and hidden matters', templates: [
      P(['Who {action}?'],{action:['sent the anonymous letter','revealed my secret','made the accusation','concealed the document','betrayed my confidence']}),
      P(['Will I discover {secret}?'],{secret:['the identity of the writer','the truth about the disappearance','who took the document','what happened to the money']}),
      P(['Is {person} withholding information?'],{person:['my neighbour','my colleague','my partner','the messenger']})
    ]},
    dreams: { label: 'Dreams and omens', templates: [
      P(['What does {dream} signify?'],{dream:['my recurring dream','the dream of the flooded house','the dream of the lost road','the dream of the falling star','the dream of an unfamiliar city']}),
      P(['Should I act upon the warning in my dream?','Is the omen favourable?','What is the meaning of the unusual sign?'])
    ]},
    spiritual: { label: 'Religious and spiritual matters', templates: [
      P(['Should I {action}?'],{action:['enter religious life','undertake the pilgrimage','join the community','leave my present spiritual path','make the vow']}),
      P(['Will my pilgrimage be completed?','Will the proposed foundation prosper?','What does the vision signify?'])
    ]},
    elections: { label: 'Elections and competitions', templates: [
      P(['Will {person} win {contest}?'],{person:['my candidate','the incumbent','my friend','my daughter','the challenger'],contest:['the election','the contest','the competition']}),
      P(['Will I win {contest}?','Should I enter {contest}?'],{contest:['the competition','the election','the tournament','the prize competition']}),
      P(['Will my team prevail?','Will the vote be decided in my favour?'])
    ]},
    decisions: { label: 'Choices and decisions', templates: [
      P(['Should I {action}?'],{action:['accept the offer','leave my present position','move away','sign the agreement','make the investment','speak to my estranged relative','sell the property','postpone the journey']}),
      P(['Which is preferable: {a} or {b}?'],{a:['the first job','remaining at home','the smaller house','starting again'],b:['the second job','moving abroad','the larger house','staying where I am']}),
      P(['Is this the right time to {action}?'],{action:['retire','begin my studies','sell the business','undertake the journey','publish the work']})
    ]},
    creativity: { label: 'Creative endeavours', templates: [
      P(['Will {work} be successful?','Will {work} be published?'],{work:['my manuscript','the novel','the collection of poems','the play','my research book']}),
      P(['Should I {action}?'],{action:['submit the manuscript','stage the play','exhibit the paintings','change my artistic direction','accept the commission']}),
      P(['Will I receive the commission?','Will the exhibition attract attention?','Will my work be recognised?'])
    ]}
  };
  // Topic-specific extensions. An optional second sentence clarifies the scope
  // of the question; it never introduces new obstacles or a hidden scenario.
  const E=(category,patterns,slots,clarifications)=>{
    questionBank[category].templates.push({...P(patterns,slots),clarifications});
  };
  E('loveMarriage',['When will {person} propose marriage?','Will {person} propose marriage soon?'],{person:['my partner','my suitor','the person courting me']},['I am asking about marriage, rather than a general commitment.','I would like to know whether it will happen within a year.']);
  E('loveMarriage',['Will {couple} remain together?','What is the future of {couple}?'],{couple:['my daughter and her fiancé','my brother and his wife','my closest friend and her husband','my son and his partner']},['I am asking about their relationship over the coming years.']);
  E('loveMarriage',['Is {person} free to marry?','Will {person} be able to marry?'],{person:['my widowed sister','my intended spouse','the person I love']},['I want to know whether marriage is possible.']);
  E('friendship',['Will {person} accept my apology?','Would {person} welcome an apology?'],{person:['my old friend','my sister','my former companion','my neighbour']},['I want to know whether making contact would be welcome.']);
  E('friendship',['Will {person} remain loyal to me?','Can I rely upon {person}?'],{person:['my closest friend','a longtime companion','my new acquaintance']},['I mean when something important is at stake.']);
  E('friendship',['Will I make friends in {place}?','Will I find companionship in {place}?'],{place:['my new town','the city','my new workplace','the village']},['I am asking about lasting friendships.']);
  E('children',['Will {person} have a child this year?','Will {person} become a parent soon?'],{person:['I','my sister','my daughter','my son','my closest friend']},['I mean within the next twelve months.']);
  E('children',['Will {child} return to live at home?','Will {child} remain in the family home?'],{child:['my eldest daughter','my younger son','my stepchild']},['I am asking where the child will live.']);
  E('children',['Will {child} succeed in {undertaking}?','Is {undertaking} a good path for {child}?'],{child:['my son','my daughter','my youngest child'],undertaking:['their apprenticeship','their studies','their chosen profession']},['I am concerned with the longer-term outcome.']);
  E('family',['Will {relation} visit us again?','When will {relation} visit us?'],{relation:['my uncle','my aunt','my elderly mother','my cousin','my brother']},['I am asking about an actual visit.']);
  E('family',['Should I live with {relation}?','Would living with {relation} be advisable?'],{relation:['my parents','my sister','my adult child','my brother']},['I mean sharing a household, not merely living nearby.']);
  E('family',['Who should inherit {asset}?','Will the family agree on what to do with {asset}?'],{asset:['the ancestral home','the family farm','the inherited furniture']},['I am asking about the family’s decision.']);
  E('lostObjects',['Is {object} inside {place}?','Will I find {object} in {place}?'],{object:['the missing keys','the lost ring','the family papers','my watch'],place:['the house','my workplace','the garden','the old shed']},['I want to know where to look first.']);
  E('lostObjects',['Was {object} misplaced or taken?','Has someone removed {object}?'],{object:['the important letter','the missing bracelet','my wallet','the old photograph']},['I am asking whether its absence was accidental.']);
  E('lostObjects',['Will {person} find {object}?','Can {person} recover {object}?'],{person:['my daughter','my father','my friend','my neighbour'],object:['the missing ring','the lost document','the old watch']},['I am asking about its eventual recovery.']);
  E('theft',['Was {suspect} responsible for {theft}?','Did {suspect} commit {theft}?'],{suspect:['the visitor','a member of the household','the former employee','the lodger'],theft:['the theft of the silver','the disappearance of the cash','the theft of the jewellery']},['I want to know whether that person was involved.']);
  E('theft',['Will the thief of {property} be identified?','Who took {property} from me?'],{property:['my bicycle','the coins','the manuscript','my jewellery']},['I am asking about the person responsible.']);
  E('theft',['Will {person} admit the deception?','Will {person} correct the false account?'],{person:['my colleague','the tradesperson','the messenger','my business partner']},['I want to know whether the truth will be acknowledged.']);
  E('missingPeople',['Has {person} reached {place}?','Will {person} reach {place} safely?'],{person:['my absent brother','the missing traveller','my daughter','the messenger'],place:['the port','the capital','their destination','home']},['I am asking about their present whereabouts.']);
  E('missingPeople',['Will news of {person} arrive?','When will I hear news of {person}?'],{person:['the lost sailor','my missing cousin','the distant relative','the absent worker']},['I am asking about receiving reliable news.']);
  E('missingPeople',['Is {person} travelling or settled?','Has {person} made a permanent home elsewhere?'],{person:['my absent father','my missing relative','the traveller']},['I want to know whether the absence is permanent.']);
  E('animals',['Will {animal} be found near {place}?','Is {animal} still near {place}?'],{animal:['my missing terrier','the escaped mare','the lost sheepdog','my cat'],place:['the farm','the house','the village','the stables']},['I am asking where the search should begin.']);
  E('animals',['Should I purchase {animal}?','Will buying {animal} prove worthwhile?'],{animal:['the young horse','the dairy cow','the breeding ram','the hunting dog']},['I am asking about the purchase itself.']);
  E('animals',['Will {animal} produce healthy offspring?','Will the breeding of {animal} be successful?'],{animal:['the mare','the ewe','the cow','the prized dog']},['I mean the coming breeding season.']);
  E('voyages',['Has {vessel} reached {port}?','When will {vessel} reach {port}?'],{vessel:['the merchant ship','the fishing vessel','the overdue steamer'],port:['the harbour','the home port','its destination']},['I am asking about its arrival, not the cargo.']);
  E('voyages',['Will {traveller} return before {time}?','Will {traveller} be home by {time}?'],{traveller:['my son','my husband','the expedition leader','my travelling friend'],time:['winter','the end of the year','the next festival']},['I am chiefly concerned with the date of return.']);
  E('voyages',['Which route should I take to {place}?','Will the journey to {place} be safe?'],{place:['the coast','the capital','the mountain town','the distant province']},['I am asking about the journey itself.']);
  E('migration',['Will my family follow me to {place}?','Will my family settle in {place}?'],{place:['the new country','the city','the countryside','my homeland']},['I am asking about a permanent move.']);
  E('migration',['Should I return to {place}?','Will returning to {place} improve my prospects?'],{place:['my home country','the town where I grew up','the family farm','the old neighbourhood']},['I mean returning there to live.']);
  E('migration',['Will my application for {permission} succeed?','When will {permission} be granted?'],{permission:['residency','citizenship','permission to migrate','a work visa']},['I am asking about formal approval.']);
  E('work',['Will {superior} recommend me for promotion?','Will {superior} support my advancement?'],{superior:['my manager','my supervisor','the director','my employer']},['I am asking about professional advancement.']);
  E('work',['Will {post} become vacant?','Will I be appointed to {post}?'],{post:['the senior position','the vacant office','the permanent post','the position of supervisor']},['I want to know about that specific position.']);
  E('work',['Will my contract be renewed by {time}?','Will I still be employed at {time}?'],{time:['the end of the year','next spring','the end of my present contract']},['I mean my employment with the same organisation.']);
  E('trades',['Will {client} accept my work?','Will {client} commission me again?'],{client:['the merchant','the household','the patron','the company']},['I am asking about the professional relationship.']);
  E('trades',['Will my skill in {craft} bring me a living?','Should I make {craft} my trade?'],{craft:['carpentry','metalworking','weaving','painting','bookbinding']},['I mean earning a livelihood from it.']);
  E('trades',['Will {apprentice} become a master?','Will {apprentice} finish their training?'],{apprentice:['my apprentice','my daughter','my son','the young trainee']},['I am asking about completing the training.']);
  E('commerce',['Will {goods} sell at a profit?','Should I purchase {goods} for resale?'],{goods:['the wool','the imported cloth','the grain','the shipment of tools','the antique furniture']},['I am asking whether the transaction will be profitable.']);
  E('commerce',['Will {buyer} complete the purchase?','Will {buyer} pay the agreed price?'],{buyer:['the prospective buyer','the dealer','the merchant','the customer']},['I am asking about the sale currently proposed.']);
  E('commerce',['Should I open a shop in {place}?','Will a shop in {place} succeed?'],{place:['the town centre','the market square','the new suburb','the village']},['I am asking about that particular location.']);
  E('money',['Will I recover {sum}?','When will {sum} be returned to me?'],{sum:['the money I lent','the disputed deposit','my unpaid wages','the missing savings']},['I am asking about repayment, not compensation.']);
  E('money',['Will {source} provide enough income?','Can I live on {source}?'],{source:['my pension','the rent from the property','the earnings of my trade','my savings']},['I mean enough for my ordinary expenses.']);
  E('money',['Should I accept {offer}?','Will {offer} improve my finances?'],{offer:['the loan','the settlement','the proposed investment','the offer to buy my shares']},['I am asking about the financial result.']);
  E('property',['Will I obtain possession of {property}?','When will I take possession of {property}?'],{property:['the cottage','the field','the family house','the leased premises']},['I am asking about actual possession.']);
  E('property',['Will {property} produce a good rent?','Should I let {property}?'],{property:['the small house','the flat','the shop','the farmhouse']},['I am considering it as a rental property.']);
  E('property',['Where is the boundary of {land}?','Will the boundary of {land} be established?'],{land:['the garden','the estate','the disputed field','my parcel of land']},['I mean the legal boundary.']);
  E('inheritance',['Will {relative} leave me {asset}?','Am I likely to inherit {asset} from {relative}?'],{relative:['my aunt','my uncle','my grandmother','my father'],asset:['the house','some land','the jewellery','a share of the estate']},['I am asking about what will pass under the will.']);
  E('inheritance',['Will {beneficiary} receive their share?','Will {beneficiary} be named as a beneficiary?'],{beneficiary:['my sister','my son','my cousin','my partner']},['I mean under the existing arrangements.']);
  E('inheritance',['When will {asset} be distributed?','Will {asset} be divided fairly?'],{asset:['the estate','the money','the inherited property','the remaining possessions']},['I am asking about the distribution itself.']);
  E('law',['Will {witness} give evidence in my favour?','Will {witness} appear in court?'],{witness:['my neighbour','the former employee','the witness','my colleague']},['I mean at the forthcoming hearing.']);
  E('law',['Will {matter} come before a judge?','When will {matter} be decided?'],{matter:['the appeal','the tenancy case','the claim','the dispute over the will']},['I am asking about a formal decision.']);
  E('law',['Should I settle {case} out of court?','Will a settlement of {case} be reached?'],{case:['the debt case','the property dispute','the lawsuit','the contract claim']},['I am asking about a negotiated settlement.']);
  E('rivals',['Will {rival} withdraw their opposition?','Can I reach an agreement with {rival}?'],{rival:['my rival','the neighbouring landowner','the competing merchant','my political opponent']},['I mean ending the dispute between us.']);
  E('rivals',['Will {rival} defeat me in {contest}?','Will I prevail over {rival} in {contest}?'],{rival:['my competitor','the challenger','my former colleague'],contest:['the election','the bid','the contest','the appointment']},['I want to know the outcome of that contest.']);
  E('rivals',['Is {person} secretly opposing me?','Will the actions of {person} come to light?'],{person:['the colleague','my neighbour','a former friend','the rival merchant']},['I am asking whether the opposition is deliberate.']);
  E('health',['Will {person} recover before {time}?','Will {person} regain their health by {time}?'],{person:['my mother','my partner','my brother','my daughter'],time:['the winter','the end of the year','the planned journey']},['I am asking about the timing of recovery.']);
  E('health',['Will {treatment} be beneficial?','Should I seek {treatment}?'],{treatment:['a second medical opinion','the proposed treatment','further medical advice']},['I want to know whether this course of care is advisable.']);
  E('health',['Will {person} be able to travel again?','Will {person} return to normal activities?'],{person:['my father','my friend','my sister','my spouse']},['I mean after their present illness.']);
  E('mortality',['Will news of {person} confirm their fate?','Will the fate of {person} become known?'],{person:['the missing sailor','my long-absent brother','the missing traveller','the soldier']},['I am asking for reliable news of the person.']);
  E('mortality',['Will {person} survive {danger}?','Will {person} emerge alive from {danger}?'],{person:['the trapped worker','my brother','the missing explorer'],danger:['the present danger','the expedition','the disaster']},['I am asking whether they will survive.']);
  E('mortality',['Will the cause of {death} be established?','Will the circumstances of {death} be made public?'],{death:['the unexplained death','my relative’s death','the sailor’s death']},['I am asking what will become known.']);
  E('education',['Will {student} gain admission to {institution}?','Will {student} be accepted by {institution}?'],{student:['my daughter','my son','my friend','I'],institution:['the university','the college','the training programme']},['I am asking about admission, not later performance.']);
  E('education',['Will I complete {course}?','When will I finish {course}?'],{course:['my degree','my apprenticeship','the research project','the language course']},['I mean completing all the formal requirements.']);
  E('education',['Should I pursue {subject} instead of my present studies?','Would further study of {subject} benefit me?'],{subject:['law','medicine','history','mathematics','astronomy']},['I am considering a change in studies.']);
  E('reputation',['Will {person} restore my good name?','Will {person} withdraw the accusation?'],{person:['my former employer','the accuser','my colleague','the public official']},['I am asking about public reputation.']);
  E('reputation',['Will I be recognised for {work}?','Will {work} earn me distinction?'],{work:['my scholarship','my service','my writing','my professional work']},['I am asking about recognition by others.']);
  E('reputation',['Will {title} be bestowed upon me?','Am I likely to receive {title}?'],{title:['the honour','the fellowship','the medal','the distinction']},['I mean the formal award.']);
  E('politics',['Will {candidate} win the next vote?','Will {candidate} retain office?'],{candidate:['the mayor','the councillor','the governor','the incumbent leader']},['I mean the next election or vote.']);
  E('politics',['Will {measure} be approved this year?','Will {measure} be rejected?'],{measure:['the proposed reform','the council plan','the new law','the public works proposal']},['I am asking about its formal adoption.']);
  E('politics',['Will {campaign} change the decision?','Will {campaign} succeed in its stated aim?'],{campaign:['the petition','the local campaign','the public protest','the appeal to the council']},['I mean the specific objective of the campaign.']);
  E('war',['Will {force} take {place}?','Can {place} resist {force}?'],{force:['the invading army','the besieging force','the rebels'],place:['the capital','the fortress','the town','the border post']},['I am asking about control of that place.']);
  E('war',['Will {force} return before {time}?','Will {force} be victorious by {time}?'],{force:['the army','the fleet','the expeditionary force'],time:['winter','the end of the year','the harvest']},['I am asking about the course of the campaign.']);
  E('war',['Will {leader} negotiate peace?','Will {leader} agree to a truce?'],{leader:['the general','the opposing ruler','the commander','the council']},['I am asking whether fighting will cease.']);
  E('captivity',['Will {prisoner} be freed this year?','Will {prisoner} receive a pardon?'],{prisoner:['the captive','my brother','the imprisoned messenger','the condemned man']},['I mean release from confinement.']);
  E('captivity',['Where is {prisoner} being held?','Will the location of {prisoner} be disclosed?'],{prisoner:['the prisoner','the missing captive','the detained sailor']},['I am asking about their place of confinement.']);
  E('captivity',['Will {prisoner} escape?','Can {prisoner} obtain freedom?'],{prisoner:['the hostage','the captive soldier','the imprisoned relative']},['I am asking about actual freedom.']);
  E('messages',['Will {recipient} answer my letter?','When will {recipient} reply?'],{recipient:['the merchant','my distant sister','the patron','my former friend']},['I am asking about a reply to my message.']);
  E('messages',['Has {letter} been delivered?','Will {letter} reach its destination?'],{letter:['my letter','the important parcel','the official notice','the invitation']},['I mean whether the recipient receives it.']);
  E('messages',['Will {news} prove accurate?','Can I rely on {news}?'],{news:['the report from abroad','the rumour','the letter I received','the announcement']},['I want to know whether the information is true.']);
  E('secrets',['Will {secret} become public?','Who will reveal {secret}?'],{secret:['the concealed agreement','the hidden relationship','the identity of the writer','the withheld information']},['I am asking about disclosure.']);
  E('secrets',['Can I discover who {act}?','Will the identity of the person who {act} be known?'],{act:['took the documents','sent the warning','made the accusation','hid the money']},['I want to identify the person responsible.']);
  E('secrets',['Is {claim} true?','Will the truth of {claim} be established?'],{claim:['the anonymous accusation','the strange rumour','the disputed account','the report I received']},['I am asking whether the claim is accurate.']);
  E('dreams',['Does {dream} concern {subject}?','What is {dream} telling me about {subject}?'],{dream:['my dream of a river','the dream of a locked door','my recurring dream','the dream of a falling tree'],subject:['a coming journey','my family','the future','my work']},['I am asking about the meaning of the dream.']);
  E('dreams',['Will {omen} prove favourable?','What does {omen} portend?'],{omen:['the appearance of the comet','the unusual bird','the strange light','the repeated sign']},['I mean the omen itself.']);
  E('dreams',['Should I act upon {sign}?','Is {sign} a warning?'],{sign:['the recurring dream','the omen','the vision','the strange coincidence']},['I want to know whether action is called for.']);
  E('spiritual',['Will {pilgrimage} be fulfilled?','Should I undertake {pilgrimage}?'],{pilgrimage:['the pilgrimage','the journey to the shrine','the retreat','the religious journey']},['I am asking about this particular undertaking.']);
  E('spiritual',['Should {person} enter religious life?','Will {person} remain in religious life?'],{person:['my son','my daughter','my brother','my friend']},['I am asking about a long-term vocation.']);
  E('spiritual',['Will {institution} flourish?','Should I support {institution}?'],{institution:['the monastery','the religious school','the charitable foundation','the community']},['I mean its future as an institution.']);
  E('elections',['Will {team} win {event}?','Will {team} reach the final of {event}?'],{team:['my team','the home side','the challengers'],event:['the tournament','the cup','the competition']},['I am asking about the eventual result.']);
  E('elections',['Will {candidate} defeat {rival}?','Will {rival} defeat {candidate}?'],{candidate:['the incumbent','my candidate','the challenger'],rival:['the opposing candidate','their principal rival','the favourite']},['I mean the final result of the election.']);
  E('elections',['Should I enter {competition}?','Will I be placed in {competition}?'],{competition:['the exhibition','the contest','the literary prize','the public competition']},['I am asking about competing, not merely attending.']);
  E('decisions',['Should I choose {a} rather than {b}?','Would {a} be preferable to {b}?'],{a:['the job nearby','the larger house','remaining in my position','a new partnership'],b:['the job overseas','the smaller house','retiring now','working alone']},['I am comparing these two options only.']);
  E('decisions',['Is this the right year to {action}?','Should I wait before I {action}?'],{action:['move house','retire','begin a business','travel abroad','return to study']},['I am chiefly asking about the timing.']);
  E('decisions',['What will result if I {action}?','Would I be better off if I {action}?'],{action:['accept the position','sell the farm','change careers','move away','take on a partner']},['I want to know the likely result of that choice.']);
  E('creativity',['Will {work} find an audience?','Will {work} receive a favourable reception?'],{work:['my novel','the play','the exhibition','the book of poems','the film']},['I am asking about its reception, not the income.']);
  E('creativity',['Will {publisher} accept {work}?','Should I submit {work} to {publisher}?'],{publisher:['the publisher','the gallery','the theatre','the journal'],work:['my manuscript','the proposal','the collection','my new work']},['I mean this particular submission.']);
  E('creativity',['Will I complete {work} this year?','When will I finish {work}?'],{work:['the novel','the painting','the manuscript','the composition','the exhibition']},['I am asking about completing the work.']);


  // Individual-question clarification rules. These are keyed to the actual
  // sentence pattern, rather than the template that happened to produce it.
  // They refer to the selected people, objects and undertakings, but do not
  // add an obstacle, motive, outcome, or hidden backstory.
  // Each rule is [pattern matcher, compatible follow-up sentences].
  const clarificationRules = {
    loveMarriage: [
      [/marry|proposal|propose|engagement/i, ['I am asking about marriage itself, not simply the continuation of the relationship.', 'I mean the formal commitment, rather than the couple’s feelings.']],
      [/return|hear from|renew|reconcil/i, ['I am asking whether we will be in direct contact again.', 'I mean a renewed relationship, not merely news of the person.']],
      [/sincere|trust/i, ['I want to know about the sincerity of the affection.']]
    ],
    friendship: [
      [/forgive|apology/i, ['I mean whether an apology would be accepted, rather than simply heard.']],
      [/friend|loyal|rely upon|companionship/i, ['I am asking whether the friendship will last beyond the present circumstances.']],
      [/withdrawn|speak|restored|renew/i, ['I mean a return to ordinary friendly contact.']]
    ],
    children: [
      [/have .*child|have .*twins|become a parent|adopt|foster/i, ['I am asking about becoming a parent, not about raising children already in the family.']],
      [/home|live/i, ['I mean where the child will make their home.']],
      [/apprentice|studies|profession|undertaking|path/i, ['I am interested in how the chosen course will turn out.']]
    ],
    family: [
      [/return|visit|hear from/i, ['I am asking about seeing the relative in person again.']],
      [/disagree|dispute|reconcil|peace/i, ['I mean an actual settlement of the disagreement.']],
      [/live with|household|family home|inherit/i, ['I am asking what arrangement the family will ultimately make.']]
    ],
    lostObjects: [
      [/where|inside|nearby|in the/i, ['I want to narrow down where {object} might be found.', 'I am asking where to search for {object}.']],
      [/found|recover/i, ['I mean recovering {object} itself, not simply learning where it went.']],
      [/misplaced|taken|removed|who has/i, ['I am asking whether {object} was deliberately removed.']]
    ],
    theft: [
      [/who|responsible|commit|stole|took|identified/i, ['I want to identify whoever was responsible for the act.']],
      [/recover/i, ['I mean recovering the property itself.']],
      [/deceiv|truth|false|admit/i, ['I want to know whether {person} is giving a truthful account.']]
    ],
    missingPeople: [
      [/where|reached|location/i, ['I am concerned with the person’s present whereabouts.']],
      [/return|home/i, ['I mean a return in person, rather than receiving a message.']],
      [/hear|news/i, ['I am asking when reliable news will reach me.']],
      [/safe|travelling|settled/i, ['I want to know the person’s present condition.']]
    ],
    animals: [
      [/where|near|return|found|recovered/i, ['I am asking about locating the animal and bringing it back.']],
      [/recover|healthy|offspring|breeding/i, ['I mean the animal’s health and wellbeing.']],
      [/sell|purchase|buying/i, ['I am asking about the wisdom of the transaction itself.']]
    ],
    voyages: [
      [/ship|vessel|steamer|harbour|port/i, ['I am asking about its arrival at the intended port.']],
      [/when|before|by winter|end of the year|festival/i, ['I am chiefly interested in when the journey will be completed.']],
      [/safe|route|crossing/i, ['I mean the safety of the journey itself.']],
      [/successful|proceed|undertake|reach/i, ['I am asking whether the journey will be completed as intended.']]
    ],
    migration: [
      [/visa|residency|citizenship|permission|application/i, ['I mean the formal decision on the application.']],
      [/settle|move|relocat|follow|return/i, ['I am speaking of a lasting change of residence.']]
    ],
    work: [
      [/promotion|position|appointment|post|office|vacant/i, ['I mean appointment to that specific position.']],
      [/contract|employ|renew|job/i, ['I mean remaining in the same employment.']],
      [/resign|retire|change employers|accept/i, ['I am asking whether making that change would be advisable.']]
    ],
    trades: [
      [/apprentice|train|qualify|master/i, ['I mean completing the training or qualification.']],
      [/skill|craft|trade|living|prosper/i, ['I mean whether {craft} could provide a steady living.']],
      [/commission|accept my work|client/i, ['I mean whether {client} will accept or commission the work.']]
    ],
    commerce: [
      [/profit|sell|stock|goods/i, ['I mean the profit or loss on {goods}.']],
      [/agreement|owed|credit|pay/i, ['I mean whether the agreed payment or obligation will be fulfilled.']],
      [/prosper|invest|partnership|business|shop|venture/i, ['I am asking whether {venture} will be commercially successful.']]
    ],
    money: [
      [/repay|debt|owed|payment|wages|receive/i, ['I mean receiving the money itself.']],
      [/lend|borrow|loan/i, ['I am asking whether the proposed loan would be wise.']],
      [/finances|investments|bonds|debts/i, ['I am concerned with the financial result rather than the timing.']]
    ],
    property: [
      [/boundary|tenant/i, ['I want to know the eventual outcome of that property matter.']],
      [/buy|purchase|obtain/i, ['I mean obtaining legal possession of the property.']],
      [/sell|rent|renovat/i, ['I am asking about the success of that particular property transaction.']]
    ],
    inheritance: [
      [/inherit|pass to me|estate/i, ['I mean whether I will legally receive {asset}.']],
      [/contest|will|executor|dispute/i, ['I mean the final decision on the inheritance.']]
    ],
    law: [
      [/win|prevail|judgement|reversed/i, ['I mean the formal judgement or decision.']],
      [/settle|settlement|claim|appeal|pursue/i, ['I am asking about the final resolution of the legal matter.']]
    ],
    rivals: [
      [/who|rumour|speaking|undermin|obstruct/i, ['I want to identify the person responsible.']],
      [/prevail|overcome|oppos|opponent/i, ['I mean the outcome of the rivalry itself.']],
      [/quarrel|confront/i, ['I am asking whether the open disagreement can be ended.']]
    ],
    health: [
      [/recover|strength|illness|improve|well enough/i, ['I mean a return to ordinary health and activity.']],
      [/travel|work|convalescence/i, ['I am asking when the person will be able to resume ordinary activities.']]
    ],
    mortality: [
      [/alive|surviv|danger|death/i, ['I mean whether the person will survive, rather than how their circumstances might change.']],
      [/cause|circumstances|public|established/i, ['I mean whether the facts will become known.']]
    ],
    education: [
      [/admission|accepted|university|college/i, ['I mean admission, not what happens during the studies.']],
      [/finish|complete|degree|course|requirements/i, ['I am asking about formally completing the course.']],
      [/pass|exam|assessment/i, ['I mean meeting the required standard.']],
      [/pursue|study|subject/i, ['I am asking whether that field of study would suit the student.']]
    ],
    reputation: [
      [/name|accusation|vindicat|reputation/i, ['I am concerned with how others will regard me publicly.']],
      [/honour|medal|fellowship|title|award/i, ['I mean receipt of the formal honour.']],
      [/recognis|distinction|work/i, ['I am asking whether {work} will earn wider recognition.']]
    ],
    politics: [
      [/vote|election|retain office|candidate/i, ['I mean the result of the next formal vote.']],
      [/law|measure|reform|approved|rejected/i, ['I am asking whether the measure will be formally adopted.']],
      [/campaign|petition|protest|appeal/i, ['I mean whether the campaign achieves its stated objective.']]
    ],
    war: [
      [/siege|resist|fortress|take|control/i, ['I mean who will hold the place when the fighting ends.']],
      [/return|victorious|campaign|winter|harvest/i, ['I am asking about the outcome of the campaign.']],
      [/peace|truce|cease/i, ['I mean a formal end to the fighting.']]
    ],
    captivity: [
      [/where|location|held/i, ['I am asking for the place of confinement.']],
      [/free|release|pardon|escape|freedom/i, ['I mean the prisoner’s actual release from confinement.']]
    ],
    messages: [
      [/answer|reply|hear|respond/i, ['I mean a reply to the original message.']],
      [/delivered|reach|receive/i, ['I am asking whether the message reaches its intended recipient.']],
      [/accurate|true|rely|rumour|report/i, ['I want to know whether the information can be trusted.']]
    ],
    secrets: [
      [/who|identity|responsible|person/i, ['I am asking who was responsible, rather than why it happened.']],
      [/true|truth|claim|accurate/i, ['I want to establish whether the claim is factual.']],
      [/public|reveal|disclos/i, ['I mean whether {secret} will be disclosed to others.']]
    ],
    dreams: [
      [/dream/i, ['I am asking about the meaning of the dream, not whether it will recur.']],
      [/omen|portend|comet|bird|light/i, ['I mean the significance of the sign itself.']],
      [/act upon|warning|sign/i, ['I am asking whether the sign calls for any action.']]
    ],
    spiritual: [
      [/pilgrimage|shrine|journey|retreat/i, ['I mean the completion of this particular spiritual undertaking.']],
      [/religious life|vocation/i, ['I am asking about a lasting vocation.']],
      [/monastery|institution|foundation|community/i, ['I am asking about the future of the institution itself.']]
    ],
    elections: [
      [/team|tournament|final|cup|match/i, ['I mean the result in the competition.']],
      [/candidate|incumbent|election|vote/i, ['I am asking about the final electoral result.']],
      [/enter|contest|exhibition|prize|placed/i, ['I mean the result of participating in the contest.']]
    ],
    decisions: [
      [/which|rather than|preferable| or /i, ['I am choosing between the two named options.']],
      [/right time|right year|wait|timing/i, ['I mean whether to act now rather than postpone the decision.']],
      [/result|better off|should/i, ['I am asking about the likely result of taking that course.']]
    ],
    creativity: [
      [/publish|publisher|journal|submit|accept/i, ['I mean acceptance for publication or presentation.']],
      [/audience|reception|recognis|attention/i, ['I am asking how the work will be received by others.']],
      [/complete|finish|this year/i, ['I am asking about completing the work itself.']],
      [/commission|exhibit|stage/i, ['I mean the opportunity to present the work.']]
    ]
  };

  function clarifyIndividualQuestion(category, pattern, chosen, rng=Math.random) {
    const rules=clarificationRules[category] || [];
    const applicable=rules.filter(([test])=>test.test(pattern));
    if (!applicable.length) return null;
    const [,sentences]=sample(applicable,rng);
    const compatible=sentences.filter(sentence=>
      [...sentence.matchAll(/\{([a-zA-Z]\w*)\}/g)]
        .every(([,slot])=>Object.hasOwn(chosen,slot)));
    if (!compatible.length) return null;
    return sample(compatible,rng).replace(/\{([a-zA-Z]\w*)\}/g,(_,slot)=>chosen[slot]);
  }

  const characterBank = {
    presentation: [
      { noun: 'woman', pronoun: 'She', possessive: 'her' },
      { noun: 'man', pronoun: 'He', possessive: 'his' }
    ],
    age: ['in their late teens','in their early twenties','in their late twenties','in their thirties','in their forties','in their fifties','in their sixties','in their seventies','well into old age','of indeterminate age'],
    dress: ['impeccably dressed','dressed shabbily but neatly','expensively but carelessly dressed','dressed with great formality','conservatively dressed','wearing practical work clothes','rather flamboyantly dressed','dressed in an old-fashioned style','plainly but neatly dressed','dressed with studied carelessness','wearing a conspicuously fine coat','dressed in an eccentric fashion','casually dressed','dressed in a sober and understated manner','wearing well-worn but carefully maintained clothes','dressed in bright, mismatched colours'],
    appearance: ['with a careworn expression','with an unusually direct gaze','with an air of quiet authority','with a rather severe expression','with a pleasant, open face','looking rather tired','with an unremarkable appearance','with an imposing bearing','with a lively and expressive face','with an apparently distracted expression'],
    demeanour: ['confident and self-possessed','rather timid','brusque and impatient','warm and engaging','reserved and watchful','garrulous and cheerful','melancholy and withdrawn','energetic and restless','awkward and self-conscious','somewhat haughty','pleasant but distant','earnest and intense','sceptical and guarded','unusually calm','apologetic and deferential','practical and matter-of-fact','slightly theatrical','diffident but friendly'],
    speech: ['speaks slowly and deliberately','speaks quickly and with enthusiasm','has a precise, formal manner of speech','speaks in short, clipped sentences','has a rambling and digressive style','speaks very quietly','uses elaborate expressions','speaks plainly and directly','seems to choose every word carefully','has a dry wit','frequently changes the subject','offers only brief replies','speaks with considerable animation','has an unusually measured voice'],
    mannerism: ['continually twists a ring','frequently glances at the clock','maintains an unusually steady gaze','rarely makes eye contact','keeps their hands carefully folded','repeatedly adjusts their spectacles','taps their fingers impatiently','looks around the room with curiosity','fidgets with a small personal possession','occasionally smiles to themselves','pauses at length before speaking','straightens their cuffs repeatedly','leans forward intently','keeps looking towards the window'],
    attitude: ['seems curious about the proceedings','appears somewhat sceptical','is clearly eager to begin','seems embarrassed to be consulting an oracle','treats the consultation with great seriousness','appears to regard the exercise as amusing','is polite but impatient','seems uncertain what to expect','is unusually familiar with the procedure','appears relieved to have arrived','waits for an invitation to speak','begins the conversation without preamble'],
    detail: ['carries a battered leather satchel','has ink-stained fingers','wears a curious antique brooch','holds an umbrella despite the clear weather','carries a folded newspaper','wears several unusual rings','has a carefully repaired coat','keeps a small notebook at hand','carries a walking stick with a silver handle','wears an old-fashioned pocket watch','has a pair of reading glasses on a cord','carries a cloth shopping bag','carries a well-thumbed book','has a tiny enamel pin on a lapel','wears a plain signet ring','holds a pair of leather gloves'],
    clothingColour: ['navy-blue','forest-green','burgundy','rust-red','mustard-yellow','deep-purple','pale-grey','cream','dark-brown','cobalt-blue','olive-green','wine-red','charcoal','dusty-pink','bright-orange','teal','black','white'],
    clothingItem: ['scarf','cardigan','jacket','coat','waistcoat','jumper','shirt','blouse','hat','shawl','tie','vest'],
    garmentDetail: ['a threadbare tweed coat','a sharply cut linen jacket','a heavy woollen shawl','a patterned silk scarf','a faded denim jacket','a battered felt hat','a broad-brimmed straw hat','a carefully mended cardigan','polished leather boots','scuffed brown shoes','a bright patterned waistcoat','a pair of immaculate white gloves']
  };
  const sample = (items, rng=Math.random) => items[Math.floor(rng()*items.length)];
  function generateQuestion(category='all', rng=Math.random, setting='mixed') {
    const historicalCategories = new Set(['war','captivity']);
    const contemporaryOnly = /(?:visa|residency|citizenship|university|insurance|managerial|permanent contract|work visa|organisation|training programme|bicycle|steamer)/i;
    const traditionalOnly = /(?:besieg|garrison|army|fleet|fortress|benefice|pilgrimage|monastery|ewe|mare|merchant.ship|goblet|master craftsperson)/i;
    const available = Object.keys(questionBank).filter(k =>
      category==='all' || k===category);
    const key = sample(available,rng);
    const group = questionBank[key];
    if (!group) throw new Error(`Unknown question category: ${category}`);
    const choices = group.templates.flatMap(template => template.patterns
      .filter(pattern => setting==='mixed' ||
        (setting==='traditional' ? !contemporaryOnly.test(pattern) && !contemporaryOnly.test(JSON.stringify(template.slots))
          : !historicalCategories.has(key) && !traditionalOnly.test(pattern)))
      .map(pattern => ({template, pattern})));
    const {template,pattern} = sample(choices.length ? choices :
      group.templates.flatMap(template => template.patterns.map(pattern => ({template,pattern}))),rng);
    const chosen = {};
    const question = pattern.replace(/\{([a-zA-Z]\w*)\}/g, (_whole, slot) => {
      if (!template.slots[slot]) throw new Error(`Undefined slot: ${slot}`);
      if (!Object.hasOwn(chosen,slot)) chosen[slot]=sample(template.slots[slot],rng);
      return chosen[slot];
    });
    // Approximately one consultation in five receives a follow-up, but
    // only if that *specific question* has a compatible clarification.
    const clarification = rng() < 0.24
      ? clarifyIndividualQuestion(key, pattern, chosen, rng) : null;
    return {category:key, categoryLabel:group.label, question,
      clarification, fullQuestion: clarification ? question + ' ' + clarification : question};
  }
  // Sketch length varies on every generation; brief sketches occur occasionally.
  // Clothing colours and concrete details are optional, not obligatory.
  function generateCharacter(rng=Math.random) {
    const person=sample(characterBank.presentation,rng);
    const pronoun=person.pronoun;
    const age=sample(characterBank.age,rng).replace(/\btheir\b/g,person.possessive);
    const dress=sample(characterBank.dress,rng);
    const demeanour=sample(characterBank.demeanour,rng);
    const speech=sample(characterBank.speech,rng);
    const gendered=text=>text.replace(/\btheir\b/g,person.possessive).replace(/\bthemselves\b/g,pronoun==='He'?'himself':'herself');
    const noun=`a ${person.noun}`;
    const garment=()=>{
      if(rng()>=0.65) return sample(characterBank.garmentDetail,rng);
      const colour=sample(characterBank.clothingColour,rng);
      const article=/^[aeiou]/i.test(colour)?'an':'a';
      return `${article} ${colour} ${sample(characterBank.clothingItem,rng)}`;
    };
    const starters=[
      `The querent is ${noun} ${age}, ${dress}.`,
      `The visitor is ${noun} ${age}, ${dress}.`,
      `A ${person.noun} ${age}, ${dress}, comes for a consultation.`,
      `The querent, ${noun} ${age}, is ${dress}.`,
      `A ${person.noun} ${age} arrives, ${dress}.`,
      `A ${person.noun} ${age}, ${dress}, sits down opposite you.`,
      `Your visitor is ${noun} ${age}, ${dress}.`,
      `The next visitor is ${noun} ${age}, ${dress}.`
    ];
    // 12% one sentence, 28% two, 35% three, 20% four, 5% five.
    const roll=rng();
    const sentenceCount=roll<0.12?1:roll<0.40?2:roll<0.75?3:roll<0.95?4:5;
    let opening=sample(starters,rng);
    // Even a one-sentence sketch may occasionally include a specific colour or garment.
    if(rng()<0.32) opening=opening.slice(0,-1)+`, with ${garment()}.`;
    const demeanourLine=sample([
      `${pronoun} seems ${demeanour}.`,
      `${pronoun} comes across as ${demeanour}.`,
      `${pronoun} appears ${demeanour}.`,
      `There is something ${demeanour} about ${person.possessive} manner.`
    ],rng);
    const speechLine=sample([
      `${pronoun} ${speech}.`,
      `In conversation, ${pronoun.toLowerCase()} ${speech}.`
    ],rng);
    const optionalLines=[
      `${pronoun} ${gendered(sample(characterBank.mannerism,rng))}.`,
      `${pronoun} ${sample(characterBank.attitude,rng)}.`,
      `${pronoun} ${sample(characterBank.detail,rng)}.`,
      `${pronoun} wears ${garment()}.`,
      `${pronoun} ${(() => { const a=sample(characterBank.appearance,rng); return a.startsWith('with ') ? 'has '+a.slice(5) : a.startsWith('looking ') ? 'looks '+a.slice(8) : 'has '+a; })()}.`
    ];
    const lines=[opening];
    const firstIsSpeech=rng()<0.4;
    if(sentenceCount>=2) lines.push(firstIsSpeech?speechLine:demeanourLine);
    if(sentenceCount>=3) lines.push(firstIsSpeech?demeanourLine:speechLine);
    if(sentenceCount>=4) lines.push(sample(optionalLines,rng));
    if(sentenceCount>=5) {
      const available=optionalLines.filter(line=>!lines.includes(line));
      lines.push(sample(available,rng));
    }
    return lines.join(' ');
  }
  // Public interface: return only the character description and the full question.
  // An occasional second sentence is included in `question` automatically.
  function generate({category='all', setting='mixed', rng=Math.random}={}) {
    const description = generateCharacter(rng);
    const {fullQuestion} = generateQuestion(category, rng, setting);
    return {description, question:fullQuestion};
  }

  const API = {generate};
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  root.DivinationGenerator = API;
})(typeof globalThis !== 'undefined' ? globalThis : this);
