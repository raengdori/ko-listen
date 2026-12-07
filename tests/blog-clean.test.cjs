const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const html=fs.readFileSync(process.env.KO_LISTEN_HTML || 'index.html','utf8');
const source=html.match(/^function cleanBlogText\(text\) \{[\s\S]*?^\}/m);
assert.ok(source,'cleanBlogText not found');
const clean=vm.runInNewContext(source[0]+'\ncleanBlogText');
const a='오늘 시장의 흐름을 살펴봅니다.';
const b='다음 문단도 그대로 유지합니다.';
const url='https://m.blog.naver.com/ranto28/224502044719#';
const cases=[
 ['article URL',url,''],['bare URL','m.blog.naver.com/ranto28/224502044719#',''],['inline URL',a+' '+url,a],['image markdown','![Image 1](https://example.org/a.jpg)',''],['linked image','[![Image 1](https://example.org/a.jpg)](https://example.org)',''],['broken image','[! Image 12 )]',''],['image marker','Image 2',''],['copyright','© Unsplash',''],['source','출처: 사진 제공자',''],['photo credit','Photo by Jane',''],['normal image sentence','이미지 분석 기술이 발전했다.','이미지 분석 기술이 발전했다.'],['normal source sentence','출처를 확인하는 과정이 중요하다.','출처를 확인하는 과정이 중요하다.'],['normal stock name','Unsplash','Unsplash'],['inline markdown link','[시장 분석](https://example.org)','시장 분석'],['normal punctuation','수익률은 3.5% (전년 대비) 상승했다.','수익률은 3.5% (전년 대비) 상승했다.'],['normal image reference','[이미지 분석] 기술을 설명한다.','[이미지 분석] 기술을 설명한다.']
];
for(const [name,input,expected] of cases) test(name,()=>assert.equal(clean(input),expected));
test('mixed article: preserve paragraphs and remove noise',()=>{const result=clean([a,url,'![Image 1](https://example.org/a.jpg)','[! Image 2 )]','© Unsplash',b].join('\n'));assert.deepEqual(result.split(/\n+/),[a,b]);});
test('idempotence',()=>{const result=clean([a,url,b].join('\n'));assert.equal(clean(result),result);});
