from playwright.sync_api import sync_playwright
with sync_playwright() as p:
 b=p.chromium.launch(args=['--no-sandbox'])
 for width in [360,768,1366]:
  page=b.new_page(viewport={'width':width,'height':850})
  page.set_default_timeout(4500)
  page.on('pageerror',lambda err:print(err))
  page.route('https://fonts.**',lambda r:r.abort())
  page.goto('http://127.0.0.1:8082',wait_until='domcontentloaded')
  assert page.is_visible('.offers')
  assert page.locator('.meals h2').bounding_box()['y'] < 600
  assert page.locator('.meals').bounding_box()['y'] < page.locator('#auth-card').bounding_box()['y']
  for term in ['Café da manhã','Churrasco no almoço','Café da tarde','Bebidas']:
   assert term in page.inner_text('.meals')
  for term in ['Piscina','Amigo oculto','15 pagamentos']:
   assert term in page.inner_text('.offers')
  assert page.is_visible('#cardapio')
  assert 'Contrafilé' in page.inner_text('.meals')
  page.click('#cardapio summary')
  for selector,expected in [('.shopping',700),('.allocation',1200)]:
   amounts = [int(v.split()[-1].replace('.','')) for v in page.locator(selector+' dd').all_inner_texts()]
   if selector=='.allocation':
    assert amounts.pop()==expected
    assert amounts[-1]==100
   assert sum(amounts)==expected
  assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
  page.click('.to-login')
  assert page.url.endswith('#auth-card')
  page.click('#tab-signup')
  assert page.is_visible('#signup-form')
  assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
  page.click('#tab-login')
  # Verifica o fluxo autenticado com serviços simulados.
  page.route('**/auth/v1/**',lambda r:r.fulfill(json={'user':{'id':'a','email':'a@example.com'},'access_token':'fake','refresh_token':'fake','expires_in':3600,'token_type':'bearer'}))
  page.route('**/api/participant-status',lambda r:r.fulfill(json={'participant':{'payment_status':'paid','full_name':'Teste'},'schedule':[['10h','Piscina']],'drawn':True,'is_admin':True}))
  person={'user_id':'b','full_name':'Teste B','email':'teste@example.org','payment_status':'pending'}
  def receive(r):
   assert r.request.post_data_json=={'participant_id':'b'}
   person['payment_status']='paid'
   r.fulfill(json={'paid_at':'now'})
  page.route('**/api/confirm-payment',receive)
  page.route('**/api/admin-dashboard',lambda r:r.fulfill(json={'participants':[person],'totals':{'paid':14 if person['payment_status']=='pending' else 15,'total':15,'confirmed_cents':112000}}))
  page.route('**/api/my-friend',lambda r:r.fulfill(json={'drawn':True,'friend_name':'Teste XYZ'}))
  page.fill('#login-email','a@example.com')
  page.fill('#login-password','password')
  page.click('#login-form button[type=submit]')
  page.wait_for_selector('#admin-stats strong')
  assert page.is_visible('.to-portal')
  assert page.is_disabled('#draw-button')
  page.once('dialog',lambda d:d.dismiss())
  page.click('#participants-table button')
  assert person['payment_status']=='pending'
  page.once('dialog',lambda d:d.accept())
  page.click('#participants-table button')
  page.wait_for_selector('#draw-button:enabled')
  assert person['payment_status']=='paid'
  assert not page.is_visible('#participants-table button')
  page.click('#friend-button')
  page.wait_for_selector('#friend-name')
  assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
  page.click('#logout-button')
  page.wait_for_selector('#login-form')
  assert not page.text_content('#friend-name')
  print(width,'ok')
