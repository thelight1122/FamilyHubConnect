<?php
declare(strict_types=1);

final class FhcStripeFailure extends RuntimeException
{
    public function __construct(public readonly string $reason, public readonly int $http = 503) { parent::__construct($reason); }
}

function fhc_stripe_cfg(?array $cfg): ?array
{
    $s = $cfg['stripe'] ?? null;
    if (!is_array($s) || !is_string($s['secret_key'] ?? null) || !preg_match('/^[sr]k_(test|live)_[A-Za-z0-9_]+$/D', $s['secret_key'], $key)
        || empty($s['webhook_secret']) || !str_starts_with((string)$s['webhook_secret'], 'whsec_')
        || !preg_match('/^acct_[A-Za-z0-9]+$/D', (string)($s['account_id'] ?? ''))
        || ($s['managed_payments'] ?? null) !== true || ($s['tax_code'] ?? '') !== 'txcd_10103000'
        || ($s['api_version'] ?? '') !== '2026-11-18.endive' || !is_array($s['prices'] ?? null) || !$s['prices']) return null;
    $s['livemode'] = $key[1] === 'live';
    // Live activation is separately reviewed, including tax and risk/revocation policy.
    if ($s['livemode'] && ($s['live_activation_approved'] ?? false) !== true) return null;
    foreach ($s['prices'] as $plan => $price) {
        if (!in_array($plan, ['monthly', 'yearly'], true) || !is_string($price) || !preg_match('/^price_[A-Za-z0-9]+$/D', $price)) return null;
    }
    if (count(array_unique($s['prices'])) !== count($s['prices'])) return null;
    foreach (['success_url', 'cancel_url'] as $field) {
        $url = parse_url((string)($s[$field] ?? ''));
        $origin = parse_url((string)($cfg['app_origin'] ?? ''));
        if (!$url || !$origin || ($url['scheme'] ?? '') !== 'https' || ($url['host'] ?? '') !== ($origin['host'] ?? '')
            || isset($url['user'], $url['pass']) || isset($url['user']) || isset($url['pass']) || isset($url['port']) || isset($url['fragment'])) return null;
    }
    $s['api_base'] = 'https://api.stripe.com/v1';
    // Only the existing, explicitly isolated integration-test environment can use loopback.
    if (($cfg['app_env'] ?? '') === 'mariadb-api-test' && isset($s['test_api_base'])
        && preg_match('#^http://127\.0\.0\.1:[0-9]{4,5}/v1$#D', (string)$s['test_api_base'])) $s['api_base'] = $s['test_api_base'];
    $s['trial_days'] = 7;
    return $s;
}

function fhc_stripe_form(array $params): string
{
    $normalize = function(mixed $value) use (&$normalize): mixed {
        if (is_bool($value)) return $value ? 'true' : 'false';
        if (is_array($value)) return array_map($normalize, $value);
        return $value;
    };
    return http_build_query($normalize($params), '', '&', PHP_QUERY_RFC3986);
}

function fhc_stripe_managed(array $object): bool
{
    return ($object['managed_payments']['enabled'] ?? null) === true
        && ($object['automatic_tax']['enabled'] ?? null) === true
        && ($object['automatic_tax']['liability']['type'] ?? null) === 'stripe';
}

/** Instance-scoped REST client: no SDK/global API key state, redirects or client-selected hosts. */
final class FhcStripeClient
{
    private bool $accountChecked = false;
    public function __construct(private array $cfg) {}
    public function request(string $method, string $path, array $params = [], ?string $idempotency = null): array
    {
        if (!preg_match('#^/[a-z_]+(?:/[A-Za-z0-9_]+)*$#D', $path)) throw new FhcStripeFailure('invalid_stripe_path');
        $headers = ['Authorization: Bearer '.$this->cfg['secret_key'], 'Stripe-Version: '.$this->cfg['api_version'], 'Accept: application/json'];
        $encoded = fhc_stripe_form($params);
        $url = $this->cfg['api_base'].$path;
        if ($method === 'GET' && $encoded !== '') $url .= '?'.$encoded;
        if ($idempotency !== null) $headers[] = 'Idempotency-Key: '.$idempotency;
        if ($method === 'POST') $headers[] = 'Content-Type: application/x-www-form-urlencoded';
        $ctx = stream_context_create(['http' => ['method' => $method, 'header' => implode("\r\n", $headers),
            'content' => $method === 'POST' ? $encoded : '', 'timeout' => 8, 'ignore_errors' => true, 'follow_location' => 0, 'max_redirects' => 0]]);
        $raw = @file_get_contents($url, false, $ctx);
        $responseHeaders = function_exists('http_get_last_response_headers') ? (http_get_last_response_headers() ?? []) : ($http_response_header ?? []);
        $status = preg_match('#^HTTP/\S+\s+(\d{3})#', (string)($responseHeaders[0] ?? ''), $match) ? (int)$match[1] : 0;
        $data = is_string($raw) ? json_decode($raw, true) : null;
        if ($status < 200 || $status >= 300 || !is_array($data)) throw new FhcStripeFailure('stripe_unavailable');
        return $data;
    }
    public function account(): void
    {
        if (!$this->accountChecked) {
            if (($this->request('GET', '/account')['id'] ?? '') !== $this->cfg['account_id']) throw new FhcStripeFailure('stripe_account_mismatch');
            $this->accountChecked = true;
        }
    }
}

final class FhcStripeBilling
{
    private FhcStripeClient $client;
    public function __construct(private PDO $db, private array $cfg, private array $appCfg)
    { $this->client = new FhcStripeClient($cfg); }
    private function one(string $sql, array $args): ?array
    { $q=$this->db->prepare($sql); $q->execute($args); return $q->fetch() ?: null; }
    private function execute(string $sql, array $args): void { $this->db->prepare($sql)->execute($args); }
    private function lock(string $key, callable $action): mixed
    {
        $name='fhc_stripe_'.substr(hash('sha256', $key), 0, 48);
        $q=$this->db->prepare('SELECT GET_LOCK(?, 2)'); $q->execute([$name]);
        if ((int)$q->fetchColumn() !== 1) throw new FhcStripeFailure('busy_retry');
        try { return $action(); } finally { $this->execute('DO RELEASE_LOCK(?)', [$name]); }
    }
    private function mode(array $object): void
    { if (($object['livemode'] ?? null) !== $this->cfg['livemode']) throw new FhcStripeFailure('stripe_mode_mismatch', 400); }
    private function id(mixed $value, string $prefix): string
    {
        $id=is_array($value) ? ($value['id'] ?? '') : $value;
        if (!is_string($id) || !preg_match('/^'.preg_quote($prefix, '/').'[A-Za-z0-9_]{1,240}$/D', $id)) throw new FhcStripeFailure('invalid_stripe_object', 400);
        return $id;
    }
    private function url(mixed $value, string $host): string
    {
        $url=is_string($value) ? parse_url($value) : false;
        if (!$url || ($url['scheme'] ?? '') !== 'https' || ($url['host'] ?? '') !== $host || isset($url['user']) || isset($url['pass']) || isset($url['port'])) throw new FhcStripeFailure('invalid_stripe_url');
        return $value;
    }
    private function customer(string $family): array
    {
        $this->execute('INSERT IGNORE INTO fhc_stripe_customers (family_id, account_id, livemode, created_at) VALUES (?, ?, ?, UTC_TIMESTAMP())', [$family,$this->cfg['account_id'],(int)$this->cfg['livemode']]);
        $row=$this->one('SELECT * FROM fhc_stripe_customers WHERE family_id=?', [$family]);
        if ($row['account_id'] !== $this->cfg['account_id'] || (bool)$row['livemode'] !== $this->cfg['livemode']) throw new FhcStripeFailure('customer_binding_mismatch');
        if ($row['customer_id'] === null) {
            if (strtotime($row['created_at'].' UTC')<time()-82800) throw new FhcStripeFailure('customer_creation_ambiguous');
            $customer=$this->client->request('POST','/customers',['metadata'=>['family_id'=>$family]],'fhc-customer-'.$family);
            $this->mode($customer); $id=$this->id($customer['id'] ?? '', 'cus_');
            if (($customer['metadata']['family_id'] ?? '') !== $family) throw new FhcStripeFailure('customer_binding_mismatch');
            $this->execute('UPDATE fhc_stripe_customers SET customer_id=? WHERE family_id=? AND customer_id IS NULL',[$id,$family]);
            $row['customer_id']=$id;
        }
        return $row;
    }
    private function price(string $plan, string $id): array
    {
        if (($this->cfg['prices'][$plan] ?? null) !== $id) throw new FhcStripeFailure('price_not_allowed',400);
        $price=$this->client->request('GET','/prices/'.$id,['expand'=>['product']]); $this->mode($price);
        $amounts=$this->cfg['unit_amounts'] ?? ['monthly'=>999,'yearly'=>9999];
        if (($price['id'] ?? '') !== $id || ($price['active'] ?? false) !== true || ($price['currency'] ?? '') !== 'usd'
            || ($price['type'] ?? '') !== 'recurring' || ($price['recurring']['interval'] ?? '') !== ($plan==='monthly'?'month':'year')
            || ($price['recurring']['interval_count'] ?? 0) !== 1 || ($price['recurring']['usage_type'] ?? '') !== 'licensed'
            || !is_array($price['product'] ?? null) || ($price['product']['active'] ?? null)!==true
            || ($price['product']['livemode'] ?? null)!==$this->cfg['livemode']
            || ($price['product']['tax_code'] ?? null)!==$this->cfg['tax_code']
            || ($price['unit_amount'] ?? null) !== ($amounts[$plan] ?? null)) throw new FhcStripeFailure('price_not_allowed',400);
        return $price;
    }
    public function checkout(string $family, string $plan): array
    {
        if (!isset($this->cfg['prices'][$plan])) throw new FhcStripeFailure('invalid_plan',400);
        return $this->lock('family:'.$family,function() use($family,$plan) {
            $this->client->account();
            $this->refreshFamilyLocked($family);
            if (fhc_billing_entitlement($this->db,$family,$this->appCfg)['entitled']) throw new FhcStripeFailure('already_entitled',409);
            if ($this->one("SELECT subscription_id FROM fhc_stripe_subscriptions WHERE family_id=? AND status IN ('incomplete','past_due','paused')",[$family])) throw new FhcStripeFailure('checkout_pending',409);
            $this->price($plan,$this->cfg['prices'][$plan]);
            $customer=$this->customer($family);
            $reservation=$this->one("SELECT * FROM fhc_stripe_checkouts WHERE family_id=? AND state IN ('creating','open','complete') ORDER BY created_at DESC LIMIT 1",[$family]);
            if ($reservation && $reservation['state']==='complete') throw new FhcStripeFailure('checkout_pending',409);
            if ($reservation && $reservation['session_id']) {
                $session=$this->client->request('GET','/checkout/sessions/'.$reservation['session_id']);
                $this->consumeSession($session,$reservation,$customer);
                if (($session['status'] ?? '')==='open' && (int)($session['expires_at'] ?? 0)>time()) {
                    if ($reservation['plan']!==$plan) throw new FhcStripeFailure('checkout_pending',409);
                    return ['ok'=>true,'url'=>$this->url($session['url'] ?? null,'checkout.stripe.com')];
                }
                if (($session['status'] ?? '')!=='expired') throw new FhcStripeFailure('checkout_pending',409);
                $reservation=null;
            }
            if (!$reservation) {
                $prior=$this->one('SELECT subscription_id FROM fhc_stripe_subscriptions WHERE family_id=? LIMIT 1',[$family]);
                $play=$this->one('SELECT token_hash FROM fhc_play_purchases WHERE family_id=? AND acknowledged=1 LIMIT 1',[$family]);
                $trial=$plan==='monthly' && !(bool)$customer['trial_consumed'] && !$prior && !$play;
                $reservation=['ref'=>bin2hex(random_bytes(16)),'family_id'=>$family,'plan'=>$plan,'price_id'=>$this->cfg['prices'][$plan],
                    'trial'=>(int)$trial,'state'=>'creating','created_at'=>gmdate('Y-m-d H:i:s'),'expires_at'=>gmdate('Y-m-d H:i:s',time()+3600),'session_id'=>null];
                $this->execute('INSERT INTO fhc_stripe_checkouts (ref,family_id,plan,price_id,trial,state,created_at,expires_at) VALUES (?,?,?,?,?,?,?,?)',[$reservation['ref'],$family,$plan,$reservation['price_id'],$reservation['trial'],'creating',$reservation['created_at'],$reservation['expires_at']]);
            }
            if ($reservation['plan']!==$plan || strtotime($reservation['created_at'].' UTC')<time()-82800) throw new FhcStripeFailure('checkout_pending',409);
            $this->price($plan,$reservation['price_id']);
            $params=['managed_payments'=>['enabled'=>true],'mode'=>'subscription','customer'=>$customer['customer_id'],'client_reference_id'=>$family,
                'line_items'=>[['price'=>$reservation['price_id'],'quantity'=>1]],'metadata'=>['family_id'=>$family,'reservation_ref'=>$reservation['ref']],
                'subscription_data'=>['metadata'=>['family_id'=>$family,'reservation_ref'=>$reservation['ref']]],
                'success_url'=>$this->cfg['success_url'],'cancel_url'=>$this->cfg['cancel_url'],
                'expires_at'=>strtotime($reservation['expires_at'].' UTC'),
                'integration_identifier'=>'familyhub_'.substr(strtr($reservation['ref'],'0123456789','abcdefghij'),0,8)];
            if ((int)$reservation['trial']===1) $params['subscription_data']['trial_period_days']=7;
            $session=$this->client->request('POST','/checkout/sessions',$params,'fhc-checkout-'.$reservation['ref']);
            $this->consumeSession($session,$reservation,$customer);
            return ['ok'=>true,'url'=>$this->url($session['url'] ?? null,'checkout.stripe.com')];
        });
    }
    private function consumeSession(array $session,array $reservation,array $customer): void
    {
        $this->mode($session);
        if (!fhc_stripe_managed($session)) {
            $this->execute("UPDATE fhc_stripe_subscriptions SET status='invalid',managed_verified=0,paid_until=NULL,trial_until=NULL,pending_until=NULL WHERE checkout_ref=?",[$reservation['ref']]);
            throw new FhcStripeFailure('managed_payments_required');
        }
        $sid=$this->id($session['id'] ?? '', 'cs_');
        if (($session['mode'] ?? '')!=='subscription' || $this->id($session['customer'] ?? '', 'cus_')!==$customer['customer_id']
            || ($session['client_reference_id'] ?? '')!==$reservation['family_id']
            || ($session['metadata']['reservation_ref'] ?? '')!==$reservation['ref'] || ($session['metadata']['family_id'] ?? '')!==$reservation['family_id']
            || ($reservation['session_id']!==null && $reservation['session_id']!==$sid)) throw new FhcStripeFailure('owner_mismatch',409);
        $state=(string)($session['status'] ?? '');
        if (!in_array($state,['open','complete','expired'],true)) throw new FhcStripeFailure('invalid_checkout_state');
        $url=$state==='open' ? $this->url($session['url'] ?? null,'checkout.stripe.com') : null;
        $this->execute('UPDATE fhc_stripe_checkouts SET session_id=?,url=?,state=? WHERE ref=?',[$sid,$url,$state,$reservation['ref']]);
        if ($state==='complete') {
            $sub=$this->id($session['subscription'] ?? '', 'sub_');
            $this->reconcileSubscription($sub,$reservation,$customer);
            $row=$this->one('SELECT status FROM fhc_stripe_subscriptions WHERE subscription_id=?',[$sub]);
            if(in_array($row['status'] ?? '',['canceled','incomplete_expired'],true))$this->execute("UPDATE fhc_stripe_checkouts SET state='closed' WHERE ref=?",[$reservation['ref']]);
        }
    }
    private function reconcileSubscription(string $id,array $reservation,array $customer): void
    {
        $sub=$this->client->request('GET','/subscriptions/'.$id); $this->mode($sub);
        if (($sub['id'] ?? '')!==$id || $this->id($sub['customer'] ?? '', 'cus_')!==$customer['customer_id']
            || ($sub['metadata']['family_id'] ?? '')!==$reservation['family_id'] || ($sub['metadata']['reservation_ref'] ?? '')!==$reservation['ref']) throw new FhcStripeFailure('owner_mismatch',409);
        $existing=$this->one('SELECT * FROM fhc_stripe_subscriptions WHERE subscription_id=?',[$id]);
        if ($existing && ($existing['family_id']!==$reservation['family_id'] || $existing['checkout_ref']!==$reservation['ref'])) throw new FhcStripeFailure('owner_mismatch',409);
        $items=$sub['items']['data'] ?? [];
        $valid=fhc_stripe_managed($sub) && is_array($items) && count($items)===1 && empty($sub['items']['has_more']) && ($items[0]['quantity'] ?? null)===1;
        $item=$valid ? $items[0] : [];
        $priceId=is_array($item['price'] ?? null) ? ($item['price']['id'] ?? '') : ($item['price'] ?? '');
        if ($priceId!==$reservation['price_id'] || ($this->cfg['prices'][$reservation['plan']] ?? '')!==$priceId) $valid=false;
        if ($valid) { try {$this->price($reservation['plan'],$priceId);} catch(FhcStripeFailure $e) {if($e->reason!=='price_not_allowed')throw $e;$valid=false;} }
        $status=$valid ? (string)($sub['status'] ?? '') : 'invalid';
        $paid=null; // Recompute only from currently verified, positive-payment invoices.
        $trial=null;
        $period=(int)($item['current_period_end'] ?? 0);
        if ($valid) {
            $invoices=$this->client->request('GET','/invoices',['subscription'=>$id,'status'=>'paid','limit'=>10]);
            foreach ($invoices['data'] ?? [] as $invoice) {
                $this->mode($invoice);
                if (($invoice['status'] ?? '')!=='paid' || !is_int($invoice['amount_paid'] ?? null) || $invoice['amount_paid']<=0 || ($invoice['currency'] ?? '')!=='usd'
                    || $this->id($invoice['customer'] ?? '', 'cus_')!==$customer['customer_id']
                    || ($invoice['parent']['subscription_details']['subscription'] ?? '')!==$id) continue;
                // Never infer payment from an event or the subscription cycle marker.
                if (!empty($invoice['lines']['has_more'])) throw new FhcStripeFailure('invoice_lines_incomplete');
                foreach ($invoice['lines']['data'] ?? [] as $line) {
                    $parent=$line['parent']['subscription_item_details'] ?? [];
                    if (($line['pricing']['price_details']['price'] ?? '')!==$priceId || ($parent['subscription_item'] ?? '')!==($item['id'] ?? '')
                        || ($parent['proration'] ?? true)!==false || ($line['quantity'] ?? null)!==1) continue;
                    $end=min((int)($line['period']['end'] ?? 0),$period);
                    if ($end>0) $paid=max($paid ?? '',gmdate('Y-m-d H:i:s',$end));
                }
            }
            if ($status==='trialing' && (int)$reservation['trial']===1 && (int)($sub['trial_end'] ?? 0)>0) {
                $start=(int)($sub['trial_start'] ?? 0);
                if ($start>=strtotime($reservation['created_at'].' UTC')-300 && $start<=time()+300) $trial=gmdate('Y-m-d H:i:s',min((int)$sub['trial_end'],$start+7*86400));
            }
        }
        if (!$valid) $paid=null;
        $pending=null;
        if(in_array($status,['incomplete','past_due','paused'],true) || ($status==='active' && ($paid===null || $paid<=gmdate('Y-m-d H:i:s')))) {
            $pending=$existing && $existing['status']===$status && $existing['pending_until']!==null ? $existing['pending_until'] : gmdate('Y-m-d H:i:s',time()+86400);
        }
        $this->db->beginTransaction();
        try {
            $this->execute('INSERT INTO fhc_stripe_subscriptions (subscription_id,family_id,checkout_ref,plan,price_id,status,paid_until,trial_until,pending_until,managed_verified,checked_at,reconcile_after)
                VALUES (?,?,?,?,?,?,?,?,?,?,UTC_TIMESTAMP(),?) ON DUPLICATE KEY UPDATE status=VALUES(status),managed_verified=VALUES(managed_verified),paid_until=VALUES(paid_until),trial_until=VALUES(trial_until),pending_until=VALUES(pending_until),checked_at=UTC_TIMESTAMP(),reconcile_after=VALUES(reconcile_after)',
                [$id,$reservation['family_id'],$reservation['ref'],$reservation['plan'],$reservation['price_id'],$status,$paid,$trial,$pending,(int)$valid,gmdate('Y-m-d H:i:s',time()+3600)]);
            $this->execute('UPDATE fhc_stripe_customers SET trial_consumed=1 WHERE family_id=?',[$reservation['family_id']]);
            $this->db->commit();
        } catch(Throwable $e) {if($this->db->inTransaction())$this->db->rollBack();throw $e;}
    }
    private function refreshFamilyLocked(string $family): void
    {
        $customer=$this->one('SELECT * FROM fhc_stripe_customers WHERE family_id=?',[$family]);
        if (!$customer || !$customer['customer_id']) return;
        if ($customer['account_id']!==$this->cfg['account_id'] || (bool)$customer['livemode']!==$this->cfg['livemode']) throw new FhcStripeFailure('customer_binding_mismatch');
        $q=$this->db->prepare("SELECT * FROM fhc_stripe_checkouts WHERE family_id=? AND state IN ('creating','open','complete') ORDER BY created_at DESC LIMIT 100");$q->execute([$family]);
        foreach($q->fetchAll() as $reservation) {
            if ($reservation['session_id']) $this->consumeSession($this->client->request('GET','/checkout/sessions/'.$reservation['session_id']),$reservation,$customer);
            else {
                $list=$this->client->request('GET','/checkout/sessions',['customer'=>$customer['customer_id'],'limit'=>100]);
                foreach($list['data'] ?? [] as $session)if(($session['metadata']['reservation_ref'] ?? '')===$reservation['ref'])$this->consumeSession($session,$reservation,$customer);
            }
        }
    }
    public function portal(string $family): array
    {
        return $this->lock('family:'.$family,function() use($family) {
            $this->client->account();
            $this->refreshFamilyLocked($family);
            $customer=$this->one('SELECT * FROM fhc_stripe_customers WHERE family_id=?',[$family]);
            if (!$customer || !$customer['customer_id'] || !$this->one("SELECT subscription_id FROM fhc_stripe_subscriptions WHERE family_id=? AND status<>'invalid' LIMIT 1",[$family])) throw new FhcStripeFailure('no_subscription',400);
            if ($customer['account_id']!==$this->cfg['account_id'] || (bool)$customer['livemode']!==$this->cfg['livemode']) throw new FhcStripeFailure('customer_binding_mismatch');
            $session=$this->client->request('POST','/billing_portal/sessions',['customer'=>$customer['customer_id'],'return_url'=>$this->cfg['cancel_url']]);
            return ['ok'=>true,'url'=>$this->url($session['url'] ?? null,'billing.stripe.com')];
        });
    }
    public function webhook(string $raw,string $signature): array
    {
        if (strlen($raw)>1048576) throw new FhcStripeFailure('invalid_signature',400);
        $timestamp=null;$signatures=[];
        foreach(explode(',',$signature) as $part) {
            [$key,$value]=array_pad(explode('=',trim($part),2),2,'');
            if($key==='t' && ctype_digit($value))$timestamp=(int)$value;
            if($key==='v1')$signatures[]=$value;
        }
        if ($timestamp===null || abs(time()-$timestamp)>300) throw new FhcStripeFailure('invalid_signature',400);
        $expected=hash_hmac('sha256',$timestamp.'.'.$raw,$this->cfg['webhook_secret']);$valid=false;
        foreach($signatures as $sig)if(hash_equals($expected,$sig))$valid=true;
        if(!$valid)throw new FhcStripeFailure('invalid_signature',400);
        $event=json_decode($raw,true);
        if(!is_array($event) || ($event['api_version'] ?? '')!==$this->cfg['api_version'] || (isset($event['account']) && $event['account']!==$this->cfg['account_id']))throw new FhcStripeFailure('invalid_event',400);
        $this->mode($event); $id=$this->id($event['id'] ?? '', 'evt_');
        $type=(string)($event['type'] ?? '');
        $types=['checkout.session.completed','checkout.session.async_payment_succeeded','checkout.session.expired','customer.subscription.created','customer.subscription.updated','customer.subscription.deleted','invoice.paid','invoice.payment_failed',
            'charge.refunded','charge.dispute.created','radar.early_fraud_warning.created'];
        if(!in_array($type,$types,true))return ['ok'=>true,'status'=>'ignored'];
        $object=(string)($event['data']['object']['id'] ?? '');
        if(!preg_match('/^[A-Za-z0-9_]{1,255}$/D',$object))throw new FhcStripeFailure('invalid_event',400);
        $this->execute('INSERT IGNORE INTO fhc_stripe_events (event_id,body_hash,type,object_id,received_at,next_attempt_at) VALUES (?,?,?,?,UTC_TIMESTAMP(),UTC_TIMESTAMP())',[$id,hash('sha256',$raw),$type,$object]);
        $row=$this->one('SELECT * FROM fhc_stripe_events WHERE event_id=?',[$id]);
        if($row['body_hash']!==hash('sha256',$raw))throw new FhcStripeFailure('event_conflict',409);
        if($row['state']==='done' || $row['state']==='review_required')return ['ok'=>true,'status'=>'duplicate'];
        if($row['state']==='failed')return ['ok'=>true,'status'=>'failed_review_required'];
        $this->processEvent($id);
        return ['ok'=>true,'status'=>'processed'];
    }
    private function processEvent(string $eventId): void
    {
        $this->lock('event:'.$eventId,function()use($eventId) {
            $row=$this->one('SELECT * FROM fhc_stripe_events WHERE event_id=?',[$eventId]);
            if(!$row || $row['state']!=='pending')return;
            try {
                if(in_array($row['type'],['charge.refunded','charge.dispute.created','radar.early_fraud_warning.created'],true)) {
                    // Durable review queue; no discretionary revocation policy is invented here.
                    $this->execute("UPDATE fhc_stripe_events SET state='review_required',last_error='owner_policy_required' WHERE event_id=?",[$eventId]);return;
                }
                $this->client->account();
                $type=$row['type'];$object=$row['object_id'];$session=null;
                if(str_starts_with($type,'checkout.session.')) {
                    $session=$this->client->request('GET','/checkout/sessions/'.$this->id($object,'cs_'));
                } else {
                    if(str_starts_with($type,'invoice.')) {
                        $invoice=$this->client->request('GET','/invoices/'.$this->id($object,'in_'));$this->mode($invoice);
                        $object=$this->id($invoice['parent']['subscription_details']['subscription'] ?? '', 'sub_');
                    }
                    $sub=$this->client->request('GET','/subscriptions/'.$this->id($object,'sub_'));$this->mode($sub);
                    $list=$this->client->request('GET','/checkout/sessions',['subscription'=>$sub['id'],'limit'=>2]);
                    if(count($list['data'] ?? [])!==1 || !empty($list['has_more']))throw new FhcStripeFailure('unbound_subscription');
                    $session=$list['data'][0];
                }
                $this->mode($session);
                $ref=$session['metadata']['reservation_ref'] ?? '';
                $reservation=is_string($ref) ? $this->one('SELECT * FROM fhc_stripe_checkouts WHERE ref=?',[$ref]) : null;
                if(!$reservation)throw new FhcStripeFailure('unbound_checkout');
                $this->lock('family:'.$reservation['family_id'],function()use($reservation,$session){
                    $customer=$this->one('SELECT * FROM fhc_stripe_customers WHERE family_id=?',[$reservation['family_id']]);
                    if(!$customer || $customer['account_id']!==$this->cfg['account_id'] || (bool)$customer['livemode']!==$this->cfg['livemode'])throw new FhcStripeFailure('owner_mismatch',409);
                    $this->consumeSession($session,$reservation,$customer);
                });
                $this->execute("UPDATE fhc_stripe_events SET state='done',attempts=attempts+1,last_error=NULL WHERE event_id=?",[$eventId]);
            } catch(Throwable $e) {
                $state=(int)$row['attempts']>=19 || strtotime($row['received_at'].' UTC')<time()-7*86400 ? 'failed' : 'pending';
                $this->execute('UPDATE fhc_stripe_events SET state=?,attempts=attempts+1,last_error=?,next_attempt_at=? WHERE event_id=?',[$state,$e instanceof FhcStripeFailure?$e->reason:'processing_failed',gmdate('Y-m-d H:i:s',time()+60),$eventId]);
                throw $e;
            }
        });
    }
    public function reconcile(): array
    {
        $this->client->account();$processed=0;$failed=0;
        $q=$this->db->query("SELECT event_id FROM fhc_stripe_events WHERE state='pending' AND next_attempt_at<=UTC_TIMESTAMP() ORDER BY next_attempt_at LIMIT 50");
        foreach($q->fetchAll() as $row) {try{$this->processEvent($row['event_id']);$processed++;}catch(Throwable){$failed++;}}
        $q=$this->db->query('SELECT family_id FROM fhc_stripe_customers WHERE customer_id IS NOT NULL AND reconcile_after<=UTC_TIMESTAMP() ORDER BY reconcile_after LIMIT 50');
        foreach($q->fetchAll() as $row) {
            $this->execute('UPDATE fhc_stripe_customers SET reconcile_after=? WHERE family_id=?',[gmdate('Y-m-d H:i:s',time()+3600),$row['family_id']]);
            try{$this->lock('family:'.$row['family_id'],fn()=>$this->refreshFamilyLocked($row['family_id']));$processed++;}catch(Throwable){$failed++;}
        }
        return ['ok'=>true,'processed'=>$processed,'failed'=>$failed];
    }
}

function fhc_stripe_entitlement(PDO $db,string $family,array $stripe): array
{
    $q=$db->prepare('SELECT s.*,c.account_id,c.livemode FROM fhc_stripe_subscriptions s JOIN fhc_stripe_customers c ON c.family_id=s.family_id WHERE s.family_id=?');$q->execute([$family]);
    $grants=[];$pending=false;$now=gmdate('Y-m-d H:i:s');$fresh=gmdate('Y-m-d H:i:s',time()-86400);
    foreach($q->fetchAll() as $row) {
        if((int)($row['managed_verified'] ?? 0)!==1 || $row['account_id']!==$stripe['account_id'] || (bool)$row['livemode']!==$stripe['livemode'] || ($stripe['prices'][$row['plan']] ?? '')!==$row['price_id'] || $row['checked_at']<$fresh)continue;
        $until=$row['status']==='trialing'?$row['trial_until']:$row['paid_until'];
        if(in_array($row['status'],['active','trialing','past_due'],true) && $until!==null && $until>$now) $grants[]=['provider'=>'stripe','product_id'=>$row['plan'],'state'=>strtoupper($row['status']),'until'=>$until];
        elseif(in_array($row['status'],['active','incomplete','past_due','paused'],true) && $row['pending_until']!==null && $row['pending_until']>$now)$pending=true;
    }
    $q=$db->prepare("SELECT r.ref FROM fhc_stripe_checkouts r JOIN fhc_stripe_customers c ON c.family_id=r.family_id
        WHERE r.family_id=? AND r.state IN ('open','creating') AND r.expires_at>? AND c.account_id=? AND c.livemode=? LIMIT 1");$q->execute([$family,$now,$stripe['account_id'],(int)$stripe['livemode']]);
    return ['grants'=>$grants,'pending'=>$pending || (bool)$q->fetchColumn()];
}
