"""Convert the supplied FindFans export to NextObsession creator inserts."""
import json,re,html,sys
from pathlib import Path
from decimal import Decimal
from urllib.parse import urlsplit,urlunsplit

FIELDS=['username','name','bio','location','website','avatar_url','banner_url','social_links','posts','photos','videos','likes','subscribers','followers','streams','audios','media','subscription_type','subscription_price_cents','subscription_current_price_cents','subscription_currency','pricing_checked_at','age','gender','updated_at']
def text(v):
    return v.strip() if isinstance(v,str) and v.strip() else None

def url(v):
    v=text(v)
    if not v:return None
    p=urlsplit(v)
    return v if p.scheme in ('http','https') and p.hostname and not p.username and not p.password else None

def avatar(v):
    v=url(v)
    if not v:return None
    p=urlsplit(v)
    if p.hostname=='thumbs.onlyfans.com' and re.match(r'^/public/files/thumbs/[^/]+/',p.path):
        return urlunsplit(('https','public.onlyfans.com',re.sub(r'^/public/files/thumbs/[^/]+/','/files/',p.path),p.query,p.fragment))
    return v

def count(v):
    return v if isinstance(v,int) and not isinstance(v,bool) and v>=0 else None

def literal(v):
    if v is None:return 'NULL'
    if isinstance(v,int):return str(v)
    if '\0' in str(v):raise ValueError('NUL in text')
    return "'"+str(v).replace("'","''")+"'"

def convert(r):
    handle=(r.get('Username') or '').strip().lstrip('@').lower()
    if not handle:
        parsed=urlsplit(r.get('URL') or '')
        if parsed.hostname in ('onlyfans.com','www.onlyfans.com'):
            handle=parsed.path.strip('/').lower()
    if not re.fullmatch(r'[a-z0-9_.-]{1,64}',handle):raise ValueError('Invalid username')
    out=dict.fromkeys(FIELDS)
    out.update(username='@'+handle,name=html.unescape(text(r.get('Creator')) or handle),bio=text(r.get('BioKeywords')),location=text(r.get('Location')),gender=text(r.get('Gender')),age=count(r.get('Age')))
    gender=(out['gender'] or '').lower()
    gender={'non-binary':'nonbinary','efmale':'female','feale':'female'}.get(gender,gender)
    out['gender']=gender if gender in ('female','male','nonbinary','other') else ('other' if gender else None)
    images=r.get('ProfileImage') or {}
    candidates=[images.get('FullHeight'),images.get('Small')]
    out['avatar_url']=next((avatar(v) for v in candidates if v and re.search(r'/avatar\.[a-z0-9]+(?:[?#]|$)',v,re.I)),None)
    out['banner_url']=next((url(v) for v in [images.get('Large'),images.get('FullHeight')] if v and re.search(r'/(?:header|header_image|banner)\.[a-z0-9]+(?:[?#]|$)',v,re.I)),None)
    stats=r.get('ProfileContents') or {}
    for src,dst in [('Images','photos'),('Videos','videos'),('Likes','likes'),('Streams','streams')]:out[dst]=count(stats.get(src))
    links=[]
    def add(v):
        if isinstance(v,list):
            for item in v:add(item)
        elif isinstance(v,dict):add(v.get('url'))
        else:
            u=url(v)
            if u and u not in [x['url'] for x in links]:links.append({'url':u})
    for v in (r.get('SocialLinks') or {}).values():add(v)
    for k in ['webcams','wishlist']:add(r.get(k))
    out['social_links']=json.dumps(links,ensure_ascii=False,separators=(',',':'))
    sub=r.get('Subscription') or {}
    price=sub.get('Price')
    if sub.get('Free') is True:
        out['subscription_type']='free';out['subscription_price_cents']=0
    elif price is not None:
        cents=Decimal(str(price))*100
        if cents<0 or cents!=cents.to_integral_value():raise ValueError('Invalid price')
        out['subscription_price_cents']=int(cents)
        out['subscription_type']='free' if cents==0 else 'paid'
    elif sub.get('Free') is False:out['subscription_type']='paid'
    # Export gives a base price, not a verified promotional price/currency/check time.
    out['updated_at']=(r.get('updatedAt') or {}).get('$date')
    return out

if __name__=='__main__':
    src=Path(sys.argv[1]);dest=Path(sys.argv[2]) if len(sys.argv)>2 else Path('.')
    dest.mkdir(parents=True,exist_ok=True)
    raw=src.read_text(encoding='utf-8-sig');repaired=False
    try:records=json.loads(raw)
    except json.JSONDecodeError:
        records=json.loads(raw.rstrip()+']');repaired=True
    rows=[];seen=set();duplicates=0;rejected=[];duplicate_names=[]
    for r in records:
        try: row=convert(r)
        except ValueError as exc:
            rejected.append({'record':len(rows)+duplicates+len(rejected)+1,'username':r.get('Username'),'reason':str(exc)})
            continue
        if row['username'] in seen:
            duplicates+=1;duplicate_names.append(row['username']);continue
        seen.add(row['username']);rows.append(row)
    statements=['-- NextObsession: add only; existing and ignored usernames are skipped.']
    for row in rows:
        bare=literal(row['username'][1:])
        values=[literal(row[k]) if k!='updated_at' or row[k] else "strftime('%Y-%m-%dT%H:%M:%fZ','now')" for k in FIELDS]
        statements.append('INSERT INTO creator ('+', '.join('"'+k+'"' for k in FIELDS)+')\nSELECT '+', '.join(values)+"\nWHERE NOT EXISTS (SELECT 1 FROM creator_ignored WHERE lower(ltrim(username,'@'))="+bare+")\nAND NOT EXISTS (SELECT 1 FROM creator WHERE lower(ltrim(username,'@'))="+bare+")\nON CONFLICT(username) DO NOTHING;")
    (dest/'creators_import.sql').write_text('\n\n'.join(statements)+'\n',encoding='utf-8')
    (dest/'creators_converted.jsonl').write_text(''.join(json.dumps(r,ensure_ascii=False)+'\n' for r in rows),encoding='utf-8')
    report={'source_records':len(records),'unique_records':len(rows),'duplicates_removed':duplicates,'rejected':rejected,'duplicate_usernames':duplicate_names,'missing_closing_bracket_repaired':repaired,'inactive_usernames':[r['Username'] for r in records if r.get('status')=='inactive'],'non_null_fields':{k:sum(r[k] is not None for r in rows) for k in FIELDS}}
    (dest/'conversion_report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    print(json.dumps({k:v for k,v in report.items() if k not in ('inactive_usernames','duplicate_usernames')},ensure_ascii=False))
