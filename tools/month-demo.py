from pathlib import Path
from datetime import datetime,timedelta,timezone
import json
root=Path(__file__).resolve().parents[1]/'app'
base=json.loads((root/'tests/fixtures/persona-history.json').read_text())
days="""A smaller promise|Can I actually get better at system design in fifteen minutes a day? I want to try that for a month.|Let's try one question tonight. What do you want to remember about caching?|43|18
Tutorial overload|I have six tabs open and somehow I know less than when I started.|What if you close five and keep just the one you can test?|22|miss
The stale value|Okay, why does my cache still show yesterday's price? That's the thing I want to figure out.|Try changing one value and watching what happens before it expires.|44|40
Sunday prep|I want to make a habit of cooking two extra portions every weekend. Otherwise Monday turns into takeout.|What would you actually look forward to reheating on Monday?|54|20
Dinner was ready|First day back and I already have a debugging call. I want to learn request tracing this week.|If you get home late, what would count as a small win?|32|12
One more reel|I keep telling myself one more reel. Tonight I want to start leaving my phone outside the room when I study.|Worth trying. If you're wiped out tonight, you can also choose rest.|21|miss
A question before dinner|I don't want to make up for yesterday. I just want to understand where a request slows down.|Can you write that question at the top of your notes before dinner?|43|15
Phone in the hallway|I'm going to put my phone by the front door tonight. Let's see if that changes anything.|Try it for one short session. You can tell me afterward how it felt.|44|22
The ninety-minute plan|I'm feeling ambitious. Ninety minutes of system design after work, no excuses.|How about keeping the first five minutes easy, just in case?|22|miss
One paragraph|I'm still annoyed about yesterday. Maybe I'll just explain a trace in my own words.|One paragraph sounds doable. You can stop there.|44|35
A proper Sunday|I miss home a bit. I want to call my parents and do the cooking today.|That sounds like a good Sunday. Want to keep the evening free?|54|rest
Speaking up at work|A teammate was talking about cursor pagination and I nodded along. Honestly I felt a bit lost.|What's one question you wish you'd asked them?|43|20
A long call home|I was up late talking to family. I'm tired, but I don't regret it.|What would a lighter evening look like today?|32|10
Deployment trouble|The deployment is stuck. I can already tell I'm not going to make it to the grocery store.|That sounds stressful. Do you want to talk it out or just get through tonight?|11|miss
Back on my feet|I thought that bug was entirely my fault. A teammate sat down with me and we figured it out together.|I'm glad you had someone in your corner. How do you feel now?|42|17
Music and an early night|I'm not touching a tutorial tonight. I want to put on music and cook.|Sounds like a night you've chosen for yourself. Enjoy it.|43|rest
Explaining pagination|I'd love to explain pagination without looking at my notes by the end of today.|Try explaining it as if a new teammate had just joined.|54|30
What changed in November|I feel like I barely did anything this month. I'm going to look at my notebook before I decide that.|What can you explain today that was confusing a few weeks ago?|43|review
I spoke up|I actually answered a pagination question in the review today. I nearly stayed quiet.|That took courage. What helped you speak up this time?|54|20
A new topic|December already. I want to understand queues well enough to explain why a job might run twice.|Good question. Could you start by drawing what happens after a retry?|33|15
The midnight scroll|I was on my phone past midnight. Skipped breakfast and now there's an urgent bug. Rough start.|That sounds like a lot at once. What's the next thing you need today?|11|miss
Twelve minutes|The bug is stable. I asked about retries at lunch and I think I finally get the idea.|Could you write down your version while it's still fresh?|43|12
Dinner with friends|Old friends are in town. I want to go out without feeling like I've fallen behind.|Enjoy dinner. A night you planned with friends counts as time well spent.|54|rest
The duplicate job|I want to see what happens if a worker crashes right after it processes a message.|What would tell you the same job ran twice?|54|40
A slow Sunday|I want a quiet day. A walk and a call home, that's all.|Sounds good. We can leave the queue example for another day.|54|rest
A late finish|Meetings ran long again. At least I have dinner in the fridge. Can we keep study short?|Of course. Pick one detail from the queue example and call it a day.|32|15
Review nerves|Barely slept. I kept replaying how that review might go. I didn't even have my phone with me.|Sounds like the review was weighing on you. How did it actually go?|32|rest
I can explain retries|I asked a teammate how we decide when to retry. I'm going to write it down with my phone in the other room.|What part would you want to remember a month from now?|54|23
Too many plans|I nearly planned exercise, cooking and two hours of studying for tonight. I know how that usually ends.|If you had to pick one small thing, what would you choose?|22|unknown
Being honest with myself|Correction about yesterday. I watched videos for half an hour. That wasn't thirty minutes of focused study.|Thanks for correcting that. What would feel like a real, manageable win tonight?|43|10""".splitlines()
assert len(days)==30
ds='persona-shibu-month-v2'
zone=timezone(timedelta(hours=5,minutes=30))
start=datetime(2026,11,12,tzinfo=zone)
R=[];E=[];refs=[];evenings=[]
def iso(t):return t.astimezone(timezone.utc).isoformat(timespec='milliseconds').replace('+00:00','Z')
def edge(a,b,typ):E.append(dict(from_=a,to=b,type=typ))
def add(k,key,text,t,data,src=[]):
 id=ds+':'+key
 R.append(dict(id=id,kind=k,text=text,eventAt=iso(t),recordedAt=iso(t),timezone='Asia/Kolkata',sharing='local' if k=='Conversation' else 'approved',data=data,sourceIds=src,current=True,datasetId=ds,synthetic=True))
 for s in src:edge(s,id,'SOURCE_OF')
 return id
def feature(k,key,text,t,src,**data):
 return add(k,key,text,t,dict(state='recorded' if k in ['Action','Mood'] else 'active',epistemicStatus='interpretation' if k in ['Review','Pattern'] else 'self_report',**data),src)
for i,row in enumerate(days):
 title,q,reply,score,outcome=row.split('|')
 d=start+timedelta(days=i);day=d.date().isoformat()
 m,e=map(int,score)
 original=[r['text'] for r in base['records'] if r['kind']=='Message' and r['id'].split(':')[-2]==day[5:]]
 assert len(original)==3
 t=d+timedelta(hours=21,minutes=(i*13+7)%55)
 intro=d+timedelta(hours=8 if i not in [11,13,14,18,20,21,25,27] else 18,minutes=(i*17+6)%55)
 evening=original[-1]
 if outcome.isdigit() and i in [2,9,16,23]:evening=original[1]+' '+evening
 if i==17:evening=original[1]+' '+evening
 if i==6:evening='I wrote down the tracing question. '+evening
 if i==28:evening='I had videos on for 30 minutes but I was switching apps. I am not sure I can count that as studying.'
 mood=['','drained','frustrated','a little tired','encouraged','really good'][m]
 evening+=f" Feeling {mood} tonight. Mood {m}/5, energy {e}/5."
 cid=add('Conversation',f'c{i}',title,t,dict(input='text',state='active',titled=True,preview=evening))
 def msg(n,role,text,at):
  mid=add('Message',f'd{i}-{n}',text,at,dict(role=role,processing='completed',attachmentIds=[],conversationId=cid,inputMethod='text'))
  edge(mid,cid,'HAS_CONTEXT');return mid
 a=msg(0,'user',q,intro);refs.append(a)
 b=msg(1,'assistant',reply,intro+timedelta(seconds=7+i%9));edge(b,a,'ABOUT')
 c=msg(2,'user',evening,t);evenings.append(c)
 if i==0:goal=feature('Goal','study','Learn system design in small sessions',intro,[a],why='Explain one concept in my own words.',start=day,plan='Start with one question and try for 15 minutes.')
 if i==3:food=feature('Habit','prep','Cook two extra portions on weekends',intro,[a],cue='Weekend groceries',replacement='Save two portions for busy work nights.')
 if i==5:phone=feature('Habit','phone','Leave my phone outside while studying',intro,[a],cue='Opening my notes',replacement='Charge the phone in the hallway.')
 add('Claim',f'f{i}',q,intro,dict(category='thought',epistemicStatus='self_report',quote=q,precision='day',originalTimeExpression='today'),[a])
 feature('Mood',f'm{i}',mood.capitalize(),t,[c],mood=mood,moodScore=m,energyScore=e,energy=str(e)+'/5',quote=evening)
 outcomeName='completed' if outcome.isdigit() or outcome=='review' else {'miss':'not_completed','rest':'rest','unknown':'unknown'}[outcome]
 activity=(f'Studied for {outcome} minutes' if outcome.isdigit() else dict(review='Reviewed my November notes',miss='Missed my study plan',rest='Chose time off from study',unknown='Uncertain study time')[outcome])
 act=feature('Action',f'a{i}',activity,t,[c],day=day,targetId=goal,outcome=outcomeName,quote=evening)
 edge(act,goal,'ABOUT')
 if i in [3,4,5,10,11,16,18,23,24,25]:edge(c,food,'ABOUT')
 if i in [5,7,8,20,21,26,27]:edge(c,phone,'ABOUT')
 if i==29:edge(a,evenings[28],'ABOUT')
def group(k,key,title,text,idx,**extra):
 return feature(k,key,text,start+timedelta(days=max(idx),hours=22,minutes=49),[evenings[j] for j in idx],title=title,**extra)
group('Pattern','short','A smaller start helped','On Nov 20 the 90-minute plan never got started. On Nov 21 a single explanation turned into 35 minutes. On Dec 11 ten minutes felt manageable.',[8,9,29])
group('Pattern','dinner','Dinner was one less decision','On Nov 16 and Dec 7 a ready meal and a short study session fit after late work. On Nov 17 dinner was ready too, but scrolling took over. Meal prep alone did not guarantee a session.',[4,5,25],counterexampleIds=[evenings[5]])
group('Pattern','focus','When the phone stayed outside','On Nov 19 and Dec 9 the phone was out of reach during focused sessions. On Dec 8 worry still disrupted sleep. Screen time cannot explain every tired day.',[7,26,27],counterexampleIds=[refs[26]])
edge(refs[26],ds+':focus','SUPPORTED_BY')
for key,title,txt,ids,left,right in [
 ('w1','One question at a time','A short tracing session survived late work. A bigger Friday plan stalled. Sunday was a deliberate break.',list(range(4,11)),4,11),
 ('w2','From uncertainty to explaining pagination','After a difficult deployment, a short restart led to a longer Saturday session.',list(range(11,18)),11,18),
 ('w3','A week with queues and retries','Two short sessions and a weekend experiment helped uncover duplicate processing. Wednesday was a missed plan. Friday and Sunday were time off.',list(range(18,25)),18,25),
 ('w4','This week so far','Monday, Wednesday and Friday added up to 48 focused minutes. Tuesday was rest. Thursday’s video time was corrected on Friday and is excluded.',list(range(25,30)),25,32),
 ('nov','November 12–30','The notes moved from caching to tracing and pagination. Smaller questions helped after missed evenings. No records before November 12.',[0,2,6,7,8,9,11,16,18],-11,19),
 ('dec','December 1–11','Queue retries became the focus. An urgent bug disrupted December 2. A small restart on December 3 led to a weekend experiment. December 10 is excluded from focused study.',[19,20,21,23,25,27,28,29],19,50)]:
 group('Review',key,title,txt,ids,period='week' if key.startswith('w') else 'month',**{'from':iso(start+timedelta(days=left)),'to':iso(start+timedelta(days=right))})
for k in ['w4','dec']:edge(ds+':'+k,refs[29],'SUPPORTED_BY');next(r for r in R if r['id']==ds+':'+k)['sourceIds'].append(refs[29])
group('Review','change','Then and now','In mid-November it was hard to choose a tutorial. By December 9 you could explain the retry policy after 23 focused minutes. The week still included tired evenings.',[1,2,27,29],period='comparison')
feature('Step','step','Write one example of a job that runs twice.',start+timedelta(days=29,hours=22),[refs[19],evenings[23]],targetId=goal)
edge(ds+':step',goal,'ABOUT')
for x in E:x['from']=x.pop('from_')
data=dict(id=ds,title='A month of work, meals and learning',synthetic=True,start='2026-11-12',end='2026-12-11',timezone='Asia/Kolkata',description='Fictional conversational case study. No real voice files or independent evidence.',records=R,edges=E)
(root/'src/domain/month.json').write_text(json.dumps(data,ensure_ascii=False))
print(len(R),len(E))
