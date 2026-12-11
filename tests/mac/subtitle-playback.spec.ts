import { test, expect } from '@playwright/test';
import fs from 'node:fs';

test('subtitles remain readable briefly between cues and controls use the Immersed mint', async ({page}) => {
  await page.goto('/');
  expect(await page.locator('#play').evaluate(button => getComputedStyle(button).backgroundColor)).toBe('rgb(182, 227, 196)');
  await page.evaluate(() => (window as any).eval(`window.__clock=.8;youtube={getCurrentTime:()=>window.__clock,getPlayerState:()=>1};source={type:'youtube',id:'test'};cues=[{start:0,end:1,text:'最初の文'},{start:3,end:4,text:'次の文',hardEnd:true}];cueIndex=-1;renderCue();`));
  await expect(page.locator('#subtitles')).toContainText(/最初.*の文/);
  await page.evaluate(() => (window as any).__clock=1.8);
  await expect(page.locator('#subtitles')).toContainText(/最初.*の文/);
  await page.evaluate(() => (window as any).__clock=2.8);
  await expect(page.locator('#subtitles')).toBeEmpty();
  await page.evaluate(() => (window as any).__clock=3.1);
  await expect(page.locator('#subtitles')).toContainText(/次.*の文/);
});

test('an isolated misheard kana does not show an unrelated dictionary definition', async ({page}) => {
  await page.goto('/');
  await page.evaluate(() => (window as any).eval(`window.__clock=.5;youtube={getCurrentTime:()=>window.__clock,getPlayerState:()=>2};source={type:'youtube',id:'test'};cues=[{start:0,end:5,text:'ヤの中と現代サバイバル'}];cueIndex=-1;renderCue();`));
  await page.getByRole('button', {name:'Look up ヤ', exact:true}).click();
  await expect(page.locator('#definitions')).toContainText('No reliable word match');
  await expect(page.locator('#definitions')).not.toContainText('melting');
});

test('replay restarts the current subtitle, cancels hover ownership, and ignores typing', async ({page}) => {
  await page.goto('/');
  await page.evaluate(() => {
    (window as any).eval(`window.__clock=12; window.__paused=false; window.__seeks=[];
      youtube={getCurrentTime:()=>window.__clock,getPlayerState:()=>window.__paused?2:1,
        seekTo:t=>{window.__clock=t;window.__seeks.push(t)},pauseVideo:()=>window.__paused=true,playVideo:()=>window.__paused=false};
      source={type:'youtube',id:'test',title:'日本語'}; cues=[{start:10,end:14,text:'政治について話します。'}];cueIndex=-1;renderCue();`);
  });
  await page.getByRole('button',{name:'Look up 政治',exact:true}).hover();
  await expect(page.locator('#lookup')).toHaveClass(/show/);
  await page.keyboard.press('r');
  await expect(page.locator('#lookup')).not.toHaveClass(/show/);
  expect(await page.evaluate(() => (window as any).__seeks.at(-1))).toBeCloseTo(10.015,3);
  await expect.poll(() => page.evaluate(() => (window as any).__paused)).toBe(false);
  await page.locator('#query').fill('r');
  await page.keyboard.press('r');
  expect(await page.evaluate(() => (window as any).__seeks.length)).toBe(1);
  await page.getByRole('button',{name:'Replay subtitle',exact:true}).click();
  expect(await page.evaluate(() => (window as any).__seeks.length)).toBe(2);
});

test('optional end-of-subtitle pause holds the finished line and resumes without pausing twice', async ({page}) => {
  await page.goto('/');
  await page.getByRole('button',{name:'Settings',exact:true}).click();
  await page.getByLabel('Pause after each subtitle',{exact:true}).check();
  await page.getByRole('button',{name:'Close panel',exact:true}).click();
  await page.evaluate(() => {
    (window as any).eval(`window.__clock=1.85;window.__paused=false;window.__pauses=0;
      youtube={getCurrentTime:()=>window.__clock,getPlayerState:()=>window.__paused?2:1,
        seekTo:t=>window.__clock=t,pauseVideo:()=>{window.__paused=true;window.__pauses++},playVideo:()=>window.__paused=false};
      source={type:'youtube',id:'test',title:'日本語'};cues=[{start:1,end:2,text:'政治について話します。'},{start:2,end:4,text:'本を読みます。'}];`);
  });
  await expect(page.locator('#subtitles')).toContainText('政治');
  await page.evaluate(() => (window as any).__clock=2.05);
  await expect.poll(() => page.evaluate(() => (window as any).__paused)).toBe(true);
  await expect(page.locator('#subtitles')).toContainText('政治');
  await page.getByRole('button',{name:'Next subtitle',exact:true}).click();
  expect(await page.evaluate(() => (window as any).__clock)).toBeCloseTo(2.015,3);
  await page.getByRole('button',{name:'Play or pause',exact:true}).click();
  await expect(page.locator('#subtitles')).toContainText('本');
  expect(await page.evaluate(() => (window as any).__pauses)).toBe(1);
  await page.reload();
  await page.getByRole('button',{name:'Settings',exact:true}).click();
  await expect(page.getByLabel('Pause after each subtitle',{exact:true})).toBeChecked();
});

test('Netflix replay and timed pause use the native bridge; live-only subtitles never guess their ends', async ({page}) => {
  await page.addInitScript(() => { (window as any).__commands=[]; (window as any).webkit={messageHandlers:{immersed:{postMessage:(x:any)=>(window as any).__commands.push(x)}}}; });
  await page.goto('/');
  await page.getByRole('button',{name:'Netflix',exact:true}).click();
  await page.evaluate(() => {
    const event=(window as any).immersedNetflixEvent;
    event({event:'state',id:'123',time:1.85,paused:false,duration:50,title:'日本語'});
    event({event:'cues',language:'ja',cues:[{start:1,end:2,text:'政治について話します。'}]});
    (window as any).eval('extras.pauseAfterSubtitle=true');
  });
  await expect(page.getByRole('button',{name:'Look up 政治',exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'Play or pause',exact:true})).toHaveAttribute('data-playing','true');
  await page.evaluate(() => (window as any).immersedNetflixEvent({event:'state',id:'123',time:2.05,paused:false,duration:50}));
  await expect.poll(() => page.evaluate(() => (window as any).__commands.some((x:any)=>x.command==='pause'))).toBe(true);
  await page.getByRole('button',{name:'Replay subtitle',exact:true}).click();
  expect(await page.evaluate(() => (window as any).__commands.filter((x:any)=>x.command==='seek').at(-1)?.value)).toBeCloseTo(1.015,3);
  expect(await page.evaluate(() => (window as any).__commands.at(-1)?.command)).toBe('play');
  await page.evaluate(() => {
    (window as any).immersedNetflixEvent({event:'reset',id:'456'});
    (window as any).immersedNetflixEvent({event:'state',id:'456',time:1,paused:false,duration:50});
    (window as any).immersedNetflixEvent({event:'line',time:1,text:'政治について話します。'});
    (window as any).__commands=[];
    (window as any).immersedNetflixEvent({event:'state',id:'456',time:6,paused:false,duration:50});
  });
  await expect(page.locator('#subtitles')).toContainText('政治');
  expect(await page.evaluate(() => (window as any).__commands.filter((x:any)=>x.command==='pause'))).toEqual([]);
});

test('Netflix video focus forwards R without interfering with edited text', async ({page}) => {
  await page.route('https://www.netflix.com/**', route=>route.fulfill({contentType:'text/html',body:'<video></video><input aria-label="Search">'}));
  await page.goto('https://www.netflix.com/watch/123');
  await page.evaluate(()=>{(window as any).__events=[];(window as any).webkit={messageHandlers:{immersedNetflix:{postMessage:(x:any)=>(window as any).__events.push(x)}}};});
  await page.addScriptTag({content:fs.readFileSync('desktop/netflix.js','utf8')});
  await page.addScriptTag({content:fs.readFileSync('desktop/netflix-bridge.js','utf8')});
  await page.keyboard.press('r');
  expect(await page.evaluate(() => (window as any).__events.filter((x:any)=>x.event==='shortcut').at(-1))).toEqual({event:'shortcut',command:'replay'});
  await page.keyboard.down('f');
  await page.keyboard.down('f');
  await page.keyboard.up('f');
  expect(await page.evaluate(() => (window as any).__events.filter((x:any)=>x.command==='fullscreen').length)).toBe(1);
  await page.getByRole('textbox').fill('r');
  await page.keyboard.press('r');
  expect(await page.evaluate(() => (window as any).__events.filter((x:any)=>x.event==='shortcut').length)).toBe(2);
});

test('Space activates a focused Settings button and text editing keeps playback keys', async ({page}) => {
  await page.goto('/');
  const settings = page.getByRole('button', {name:'Settings', exact:true});
  await settings.focus();
  await page.keyboard.press('Space');
  await expect(page.locator('#panel')).toBeVisible();
  await page.getByRole('button', {name:'Close panel', exact:true}).click();
  await page.evaluate(() => {
    const editor = document.createElement('div');
    editor.contentEditable = 'true';
    editor.id = 'test-editor';
    document.body.append(editor);
    editor.focus();
  });
  await page.keyboard.type('k f');
  await expect(page.locator('#test-editor')).toHaveText('k f');
});

test('dictionary meanings retain their first occurrence and expand with Space', async ({page}) => {
  await page.goto('/');
  await page.evaluate(() => (window as any).eval(`
    lookupEntries = [{definitions: ['one', 'two', 'one', 'three', 'four']}];
    renderDefinitions();
    document.body.append(document.getElementById('definitions'));
  `));
  const entries = page.locator('#definitions');
  await expect(entries.locator('.dictionarySense:visible p')).toHaveText(['one','two','three']);
  const more = entries.locator('summary');
  await expect(more).toHaveText('More meanings (1)');
  await more.focus();
  await page.keyboard.press('Space');
  await expect(entries.locator('.dictionarySense:visible p')).toHaveText(['one','two','three','four']);
});

test('holding a playback toggle performs one action per physical key press', async ({page}) => {
  await page.goto('/');
  await page.evaluate(() => {
    window.eval("youtube={getCurrentTime:()=>0,getPlayerState:()=>2,playVideo(){},pauseVideo(){}}");
    const button = document.getElementById('play')!;
    button.dataset.activations = '0';
    button.addEventListener('click', () => {
      button.dataset.activations = String(Number(button.dataset.activations) + 1);
    });
  });
  await expect(page.locator('#play')).toBeEnabled();
  for (const key of ['k', 'Space']) {
    await page.keyboard.down(key);
    await page.keyboard.down(key);
    await page.keyboard.down(key);
    await page.keyboard.up(key);
  }
  await expect(page.locator('#play')).toHaveAttribute('data-activations', '2');
});
