import {test,expect} from './test';
test.setTimeout(90000);
for(const path of ['/must-eats','/kategorie','/kategorie/pizza','/bezirk','/bezirk/mitte','/news','/packs','/about']) test(`landscape page ${path}`,async({page})=>{
 await page.setViewportSize({width:844,height:390});
 const response=await page.goto(path,{waitUntil:'domcontentloaded'});expect(response?.status()).toBe(200);
 await expect(page.locator('h1').first()).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(845);
 await page.screenshot({path:`/tmp/eat-this-audit-${path.replaceAll('/','-')}.png`});
});
test('landscape chat has room for conversation',async({page})=>{
 await page.setViewportSize({width:844,height:390});await page.goto('/about');
 await expect(page.locator('html')).toHaveAttribute('data-active-page', 'about');
 await expect(async()=>{ await page.locator('#burgerBtn').click(); await expect(page.locator('#burgerBtn')).toHaveAttribute('aria-expanded','true',{timeout:1000}); }).toPass({timeout:15000});await page.getByRole('button',{name:'Frag Remy',exact:true}).click();
 const panel=page.locator('#buddy-panel');await expect(panel).toBeVisible({timeout:30000});
 await page.screenshot({path:'/tmp/eat-this-audit-remy.png'});
 expect((await panel.boundingBox())!.height).toBeGreaterThan(320);
});
for(const width of [667,844]) test('landscape signup '+width,async({page})=>{
 await page.setViewportSize({width,height:width===667?375:390});await page.goto('/about');
 await expect(page.locator('html')).toHaveAttribute('data-active-page', 'about');
 await expect(async()=>{ await page.locator('#burgerBtn').click(); await expect(page.locator('#burgerBtn')).toHaveAttribute('aria-expanded','true',{timeout:1000}); }).toPass({timeout:15000});
 await page.getByRole('dialog',{name:'Navigation',exact:true}).getByRole('button',{name:'Anmelden',exact:true}).click();
 const panel=page.locator('[data-login-panel]');
 await expect(panel).toBeVisible({timeout:30000});
 await expect.poll(()=>panel.evaluate(el=>el.scrollHeight-el.clientHeight)).toBeLessThanOrEqual(1);
 await expect(panel.locator('input')).toBeInViewport({ratio:1});
 await expect(panel.getByRole('link').last()).toBeInViewport({ratio:1});
 await page.screenshot({path:`/tmp/eat-this-landscape-login-${width}.png`});
});
test('phone landscape keeps the district photos aligned and only marks favorites', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Touch layout');
  await page.goto('/bezirk/mitte');
  const top = page.locator('#restaurants');
  const more = page.locator('[data-district-directory]');
  for (const [width, height] of [[667, 375], [844, 390], [932, 430]]) {
    await page.setViewportSize({ width, height });
    await expect(top.locator('h2')).toHaveCSS('clip-path', 'inset(50%)');
    await expect(top.getByRole('img', { name: 'Eat This Favorite', exact: true }).first()).toBeVisible();
    await expect(more.locator('[aria-label="Eat This Favorite"]')).toHaveCount(0);
    const first = (await top.locator('[data-spot-photo]').first().boundingBox())!;
    const other = (await more.locator('[data-spot-photo]').first().boundingBox())!;
    expect(other.width, String(width)).toBeCloseTo(first.width, 0);
    expect(other.height, String(width)).toBeCloseTo(first.height, 0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
});

test('landscape cards align and district photos stay compact',async({page})=>{
 await page.setViewportSize({width:844,height:390});await page.goto('/must-eats',{waitUntil:'domcontentloaded'});
 const item=page.locator('[class*="MustEatsSection_featureItem"]').first();
 await item.scrollIntoViewIfNeeded();
 await expect.poll(()=>item.locator('img').evaluate((el:HTMLImageElement)=>el.complete && el.naturalWidth>0)).toBe(true);
 const card=await item.locator('[class*="MustEatsSection_card"]').first().boundingBox();
 const caption=await item.locator('[class*="MustEatsSection_caption"]').boundingBox();
 expect(Math.abs(card!.x-caption!.x)).toBeLessThan(2);
 await page.screenshot({path:'/tmp/eat-this-aligned-musteats.png'});
 await page.goto('/bezirk/mitte',{waitUntil:'domcontentloaded'});
 const photo=page.locator('#restaurants [data-spot-photo]').first();
 await photo.scrollIntoViewIfNeeded();
 expect((await photo.boundingBox())!.height).toBeLessThan(200);
 await page.screenshot({path:'/tmp/eat-this-compact-district.png'});
});
for(const [width,height] of [[390,844],[820,1180],[1440,1000],[667,375]]) test('page layouts '+width+'x'+height,async({page})=>{
 await page.setViewportSize({width,height});
 for(const path of ['/must-eats','/kategorie','/kategorie/pizza','/bezirk','/bezirk/mitte','/news','/packs','/about']){
 await page.goto(path,{waitUntil:'domcontentloaded'});await expect(page.locator('h1').first()).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
 }
});

test('pack detail fits landscape',async({page})=>{
 await page.setViewportSize({width:667,height:375});await page.goto('/packs',{waitUntil:'domcontentloaded'});
 const href=await page.locator('a[href^="/pack/"]').first().getAttribute('href');
 expect(href).toBeTruthy();await page.goto(href!,{waitUntil:'domcontentloaded'});
 await expect(page.locator('h1')).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(668);
 await page.screenshot({path:'/tmp/eat-this-pack-detail-landscape.png'});
});
