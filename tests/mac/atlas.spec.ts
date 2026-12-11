import { test, expect } from '@playwright/test';

test('Atlas German definitions appear in the Mac popup, saved snapshot and search', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => (window as unknown as { eval(s: string): Promise<void> }).eval(`openLookup({text:'日本語',lemma:'日本語',reading:'にほんご',grammar:[],pos:'noun'},true)`));
  await expect(page.locator('#definitions')).toContainText(/Japanisch|japanisch/);
  await expect(page.locator('#definitions .dictionarySense p').first()).toBeInViewport();
  const installed = await (await page.request.get('/api/desktop/dictionary-update')).json();
  await expect(page.locator('#definitions')).toContainText('Kotoba Atlas · ' + installed.current + ' · Deutsch');
  const meaning = await page.evaluate(() => (window as unknown as { eval(s: string): string }).eval('lookupWordRecord().meaning'));
  expect(meaning).toMatch(/Japanisch|japanisch/);
  await page.screenshot({ path: 'work/atlas-mac-lookup.png' });
  await page.locator('#closeLookup').click();
  await page.getByRole('button', { name: 'Words', exact: true }).click();
  await page.getByLabel('Search dictionary').fill('Katze');
  await expect(page.locator('.dictionaryResult').first()).toContainText(/Katze/);
});

test('legacy English entries remain readable when no preferred definitions are supplied', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => (window as unknown as { eval(s: string): void }).eval(`lookupEntries=[{slug:'legacy',source:'JMdict',japanese:[{word:'猫',reading:'ねこ'}],senses:[{english_definitions:['cat'],parts_of_speech:['noun']}]}];renderDefinitions();document.getElementById('lookup').classList.add('show');`));
  await expect(page.locator('#definitions')).toContainText('cat');
  await expect(page.locator('#definitions')).not.toContainText('noun');
  await page.evaluate(()=>(window as any).eval('extras.dictionaryDetails=true;renderDefinitions();'));
  await expect(page.locator('#definitions')).toContainText('noun');
});

test('selecting a search hit keeps its specific meanings without requesting the headword again', async ({page}) => {
  await page.route('**/api/immersion/search?**', route => route.fulfill({json:{data:[
    {slug:'bridge', japanese:[{word:'橋',reading:'はし'}], definitions:['a bridge']},
    {slug:'name', japanese:[{word:'橋',reading:'はし'}], definitions:['Hashi (surname)']},
  ]}}));
  let lookups = 0;
  await page.route('**/api/immersion/dictionary?**', route => {
    lookups++;
    return route.fulfill({json:{data:[]}});
  });
  await page.goto('/');
  await page.getByRole('button', {name:'Words',exact:true}).click();
  const search = page.getByRole('textbox', {name:'Search dictionary'});
  await search.fill('橋');
  await search.press('Enter');
  const surname = page.getByRole('button', {name:/橋.*はし.*surname/});
  await expect(surname.locator('[lang="ja"]')).toContainText('はし');
  await surname.click();
  await expect(page.locator('#definitions')).toContainText('Hashi (surname)');
  await expect(page.locator('#definitions')).not.toContainText('a bridge');
  expect(lookups).toBe(0);
  await expect(page.locator('#previousWord')).toBeDisabled();
  await expect(page.locator('#nextWord')).toBeDisabled();
  const record = await page.evaluate(() => (window as any).eval('lookupWordRecord()'));
  expect(record.meaning).toBe('Hashi (surname)');
  expect(record.sentence).toBe('');
});

test('older dictionary responses cannot refill a new generation of study caches', async ({page}) => {
  await page.goto('/');
  const result = await page.evaluate(async () => (window as any).eval(`
    (async () => {
      const original = api, pending = [];
      api = (route) => new Promise(resolve => pending.push({route, resolve}));
      const token = {text:'猫', lemma:'猫', reading:'ねこ', pos:'noun', proper:false};
      const ask = () => [dictionaryFor(token), analyze('猫'), contextFor({word:'猫'})];
      const finish = (batch, label) => {
        batch[0].resolve({data:[label]});
        batch[1].resolve({tokens:[], dictionary:{}});
        batch[2].resolve({status:'ready', label});
      };
      try {
        const old = ask();
        const popup = openLookup(token, true);
        refreshStudyDictionary();
        const fresh = ask();
        finish(pending.slice(0, 3), 'old');
        await Promise.all([...old, popup]);
        const sizes = [dictionaryCache.size, analysisCache.size, contextCache.size];
        const same = ask();
        finish(pending.slice(3, 6), 'new');
        const [,curr] = await Promise.all([Promise.all(fresh), Promise.all(same)]);
        return {sizes, requests:pending.length, dict:curr[0].data[0], context:curr[2].label, closed:!selected && !document.querySelector("#lookup").classList.contains("show")};
      } finally { api = original; }
    })()
  `));
  expect(result).toEqual({sizes:[0,0,0], requests:6, dict:'new', context:'new', closed:true});
});
