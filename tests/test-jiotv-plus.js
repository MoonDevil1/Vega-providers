const assert=require("node:assert/strict");
const {catalog,genres}=require("../dist/jiotvplus/catalog.js");
const {getPosts,getSearchPosts}=require("../dist/jiotvplus/posts.js");
const {getMeta}=require("../dist/jiotvplus/meta.js");
const {getEpisodes}=require("../dist/jiotvplus/episodes.js");
const {getStream}=require("../dist/jiotvplus/stream.js");
const {getSettingsSchema}=require("../dist/jiotvplus/settings.js");
const {getBridgeManifest}=require("../dist/jiotvplus/api.js");

const profile="https://cncverse.dpdns.org/u/test-profile/manifest.json";
const makeId=(title,poster,nation="News",extra={})=>"cnc:"+Buffer.from("JioTvPlus::"+JSON.stringify([{url:"https://origin.example.test/"+title.replace(/\s+/g,"-")+".m3u8",title,poster,nation,...extra}])).toString("base64");
const metas=[
  {id:makeId("Sports HD","https://img.media.jio.com/sports.jpg","Sports"),type:"tv",name:"Sports HD",poster:"https://img.media.jio.com/sports.jpg",posterShape:"landscape",background:"https://img.media.jio.com/sports.jpg",description:"Sports"},
  {id:makeId("News 24","https://img.media.jio.com/news.jpg","News"),type:"tv",name:"News 24",poster:"https://img.media.jio.com/news.jpg",posterShape:"landscape",description:"News"},
  {id:makeId("Movie Channel","https://img.media.jio.com/movie.jpg","Movies"),type:"tv",name:"Movie Channel",poster:"https://img.media.jio.com/movie.jpg",posterShape:"landscape",description:"Movies"},
  {id:makeId("Business News Channel","https://img.media.jio.com/business-news.jpg","Business News"),type:"tv",name:"Business News Channel",poster:"https://img.media.jio.com/business-news.jpg",posterShape:"landscape",description:"Business News"},
  {id:makeId("Plus Test2 HD","https://img.media.jio.com/test2.jpg","News"),type:"tv",name:"Plus Test2 HD",poster:"https://img.media.jio.com/test2.jpg",posterShape:"landscape",description:"News"},
  {id:makeId("Plus Test3 HD","https://img.media.jio.com/test3.jpg","Sports"),type:"tv",name:"Plus Test3 HD",poster:"https://img.media.jio.com/test3.jpg",posterShape:"landscape",description:"Sports"},
  {id:makeId("Latest TV","https://img.media.jio.com/latest.jpg","News"),type:"tv",name:"Latest TV",poster:"https://img.media.jio.com/latest.jpg",posterShape:"landscape",description:"News"}
];
const targetId=metas[0].id;
function contextFactory(){
  const values=new Map([["jiotvplus_manifest_url",profile]]);
  const calls=[];
  const manifest={name:"CNCVerse test profile",catalogs:[{id:"cnc_JioTvPlus_tv",type:"tv",name:"Jio Tv + (tv)",extra:[{name:"genre",options:["News","Sports","Movies"]},{name:"search"}]}]};
  const media=[
    {name:"donation link",title:"support CNCVerse",externalUrl:"https://cncverse.pages.dev"},
    {name:"JioTVPlusProvider Auto • HLS",title:"Auto • HLS",url:"https://media.example.test/auto.m3u8",behaviorHints:{notWebReady:true,proxyHeaders:{request:{"User-Agent":"Bridge Android UA"}}}},
    {name:"JioTVPlusProvider 1080p • DASH",title:"1080p • DASH",url:"http://media.example.test/secure/live.m3u8?token=abc",quality:"1080p",drm:{type:"clearkey",clearKeys:{"0123456789abcdef0123456789abcdef":"abcdef0123456789abcdef0123456789"}}}
  ];
  const axios={
    get:async(url,config={})=>{
      calls.push({url,config});
      if(url.endsWith("/manifest.json"))return{status:200,data:manifest};
      if(url.includes("/catalog/tv/")){
        const genreMatch=url.match(/\/genre=([^/]+)\.json/);
        const genre=genreMatch?decodeURIComponent(genreMatch[1]):"";
        // Simulate CNCVerse returning a mixed catalogue even for a genre filter.
        return{status:200,data:{metas:genre?metas:metas}};
      }
      if(url.includes("/meta/tv/"))return{status:200,data:{meta:metas[0]}};
      if(url.includes("/stream/tv/"))return{status:200,data:{streams:media}};
      throw new Error("Unexpected URL "+url);
    }
  };
  return {ctx:{axios,commonHeaders:{"User-Agent":"Vega Test"},cheerio:{},openWebView:async()=>({data:"",cookies:"",cookieMap:{},userAgent:"",url:""}),kvStore:{get:async key=>values.get(key),set:async(key,value)=>values.set(key,value),delete:async key=>values.delete(key),keys:async()=>Array.from(values.keys()),clear:async()=>values.clear()}},calls,media};
}
(async()=>{
  const test=contextFactory();

  const shelves=await catalog({providerContext:test.ctx});
  assert.deepEqual(shelves.map(x=>x.title),["All Channels","News","Sports","Movies","Business News","Other"]);
  assert.deepEqual((await genres({providerContext:test.ctx})).map(x=>x.title),["News","Sports","Movies","Business News","Other"]);

  const sports=await getPosts({filter:"genre:Sports",page:1,providerContext:test.ctx});
  assert.equal(sports.length,1);
  assert.equal(sports[0].title,"Sports HD");
  assert.equal(sports[0].image,"https://img.media.jio.com/sports.jpg");
  assert.equal(sports[0].cornerTag,"HD • LIVE");
  assert.equal(sports[0].tag,"Sports");
  assert.equal(sports[0].link,targetId);

  const all=await getPosts({filter:"all",providerContext:test.ctx});
  assert.equal(all.length,7);
  assert.deepEqual(all.map(item=>item.tag).sort(),["Business News","Movies","News","News","Other","Other","Sports"]);
  const businessNews=await getPosts({filter:"genre:Business%20News",providerContext:test.ctx});
  assert.equal(businessNews.length,1);
  assert.equal(businessNews[0].tag,"Business News");
  const news=await getPosts({filter:"genre:News",providerContext:test.ctx});
  assert.deepEqual(news.map(item=>item.title).sort(),["Latest TV","News 24"],
    "numbered placeholder channels must not leak into the News shelf");
  const other=await getPosts({filter:"genre:Other",providerContext:test.ctx});
  assert.deepEqual(other.map(item=>item.title).sort(),["Plus Test2 HD","Plus Test3 HD"],
    "numbered placeholders must be isolated under Other even when their source nation differs");
  assert.equal((await getSearchPosts({searchQuery:"movie",providerContext:test.ctx}))[0].title,"Movie Channel");
  assert.deepEqual((await getSearchPosts({searchQuery:"no match",providerContext:test.ctx})),[]);

  const meta=await getMeta({link:targetId,providerContext:test.ctx});
  assert.equal(meta.title,"Sports HD");
  assert.equal(meta.image,"https://img.media.jio.com/sports.jpg");
  assert.equal(meta.type,"series");
  assert.equal(meta.linkList[0].directLinks[0].link,targetId);
  assert.ok(meta.linkList.some(x=>x.title==="Sports"&&x.episodesLink));

  const episodes=await getEpisodes({url:"channels|genre=Sports|"+encodeURIComponent(metas[1].id),providerContext:test.ctx});
  assert.equal(episodes.length,1);
  assert.equal(episodes[0].link,targetId);
  const allEpisodes=await getEpisodes({url:"channels|all|"+encodeURIComponent(metas[2].id),providerContext:test.ctx});
  assert.equal(allEpisodes.length,7);
  assert.equal(allEpisodes[0].link,metas[2].id);

  const streams=await getStream({link:targetId,type:"series",providerContext:test.ctx});
  assert.equal(streams.length,2);
  assert.equal(streams[0].type,"m3u8");
  assert.equal(streams[0].headers["User-Agent"],"Bridge Android UA");
  assert.ok(streams[0].tags.includes("Not Web Ready"));
  assert.equal(streams[1].quality,"1080");
  assert.equal(streams[1].drm.type,"clearkey");
  assert.ok(streams[1].link.includes("token=abc"));
  assert.deepEqual(await getStream({link:targetId,type:"series",providerContext:test.ctx,isDownload:true}),[]);
  assert.ok(test.calls.some(call=>call.url.includes("/stream/tv/cnc%3A")));

  const settings=await getSettingsSchema({providerContext:test.ctx});
  assert.equal(settings[0].key,"jiotvplus_manifest_url");
  assert.equal(settings[0].defaultValue,"https://cncverse.dpdns.org/u/p_dldomgt4el0003/manifest.json");

  // The old built-in default is migrated automatically, but a user's custom
  // profile URL must remain untouched.
  const migration=contextFactory();
  migration.ctx.kvStore.get=async key=>key==="jiotvplus_manifest_url"
    ?"https://cncverse.dpdns.org/u/p_nt9abn9ebjjgaf/manifest.json":undefined;
  await getBridgeManifest(migration.ctx);
  assert.ok(migration.calls.some(call=>call.url==="https://cncverse.dpdns.org/u/p_dldomgt4el0003/manifest.json"));
  const custom=contextFactory();
  custom.ctx.kvStore.get=async key=>key==="jiotvplus_manifest_url"
    ?"https://cncverse.dpdns.org/u/custom-profile/manifest.json":undefined;
  await getBridgeManifest(custom.ctx);
  assert.ok(custom.calls.some(call=>call.url==="https://cncverse.dpdns.org/u/custom-profile/manifest.json"));
  console.log("Jio TV Plus tests passed: encoded JioTV category extraction, unique genre shelves, search, channel artwork, channel switching, live HLS/DASH mapping, headers, DRM, and manifest settings.");
})().catch(error=>{console.error(error);process.exitCode=1;});
