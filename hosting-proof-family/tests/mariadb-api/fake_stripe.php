<?php
declare(strict_types=1);
// Loopback-only fake provider used by the real API/MariaDB acceptance suite.
$dir=getenv('FAKE_STRIPE_DIR');
header('Content-Type: application/json');
function reply(int $status,array $data): never {http_response_code($status);echo json_encode($data);exit;}
if(!$dir || !is_dir($dir))reply(503,[]);
if(is_file($dir.'/down'))reply(503,['error'=>['message'=>'simulated outage']]);
if(($_SERVER['HTTP_STRIPE_VERSION'] ?? '')!=='2026-11-18.endive')reply(400,['error'=>'version']);
if(!str_starts_with($_SERVER['HTTP_AUTHORIZATION'] ?? '', 'Bearer rk_test_'))reply(401,[]);
$method=$_SERVER['REQUEST_METHOD'];$path=parse_url($_SERVER['REQUEST_URI'],PHP_URL_PATH);
$params=[];if($method==='POST')parse_str(file_get_contents('php://input'),$params);
file_put_contents($dir.'/requests.log',$method.' '.$path."\n",FILE_APPEND|LOCK_EX);
$idem=$_SERVER['HTTP_IDEMPOTENCY_KEY'] ?? '';$cache=$dir.'/idem_'.hash('sha256',$idem).'.json';
if($idem && is_file($cache)) {
    $saved=json_decode(file_get_contents($cache),true);
    if($saved['hash']!==hash('sha256',json_encode([$path,$params])))reply(409,['error'=>'idempotency_mismatch']);
    reply(200,$saved['data']);
}
function saveObject(array $data): never {
    global $dir,$idem,$cache,$params,$path;
    file_put_contents($dir.'/'.$data['id'].'.json',json_encode($data));
    if($idem)file_put_contents($cache,json_encode(['hash'=>hash('sha256',json_encode([$path,$params])),'data'=>$data]));
    if($path==='/v1/checkout/sessions' && is_file($dir.'/drop_checkout_response'))reply(503,['error'=>'simulated_ambiguous_response']);
    reply(200,$data);
}
function nextId(string $prefix): string {global $dir;$p=$dir.'/counter_'.$prefix;$n=is_file($p)?(int)file_get_contents($p):0;$n++;file_put_contents($p,(string)$n);return $prefix.$n;}
if($path==='/v1/account')reply(200,['id'=>is_file($dir.'/wrong_account')?'acct_Wrong':'acct_FhcTest']);
if($method==='POST' && $path==='/v1/customers')saveObject(['id'=>nextId('cus_'),'object'=>'customer','livemode'=>false,'metadata'=>$params['metadata'] ?? []]);
if($method==='POST' && $path==='/v1/checkout/sessions') {
    if(($params['managed_payments']['enabled'] ?? '')!=='true' || isset($params['automatic_tax']))reply(400,['error'=>'boolean_contract']);
    if(isset($params['payment_method_types']) || !isset($params['integration_identifier']))reply(400,['error'=>'request_contract']);
    file_put_contents($dir.'/last_checkout.json',json_encode($params));
    $id=nextId('cs_test_');
    file_put_contents($dir.'/request_'.$id.'.json',json_encode($params));
    saveObject(['id'=>$id,'object'=>'checkout.session','mode'=>'subscription','livemode'=>false,'customer'=>$params['customer'],
        'metadata'=>$params['metadata'],'client_reference_id'=>$params['client_reference_id'],'subscription'=>null,
        'managed_payments'=>['enabled'=>true],'automatic_tax'=>['enabled'=>true,'liability'=>['type'=>'stripe']],
        'status'=>'open','expires_at'=>(int)$params['expires_at'],'url'=>'https://checkout.stripe.com/c/pay/'.$id]);
}
if($method==='POST' && $path==='/v1/billing_portal/sessions')reply(200,['id'=>'bps_test','url'=>'https://billing.stripe.com/p/session/test']);
if($method==='GET' && $path==='/v1/checkout/sessions') {
    $rows=[];foreach(glob($dir.'/cs_*.json') as $file) {
        $row=json_decode(file_get_contents($file),true);
        if(isset($_GET['customer']) && $row['customer']!==$_GET['customer'])continue;
        if(isset($_GET['subscription']) && $row['subscription']!==$_GET['subscription'])continue;
        $rows[]=$row;
    }
    reply(200,['object'=>'list','data'=>$rows,'has_more'=>false]);
}
if($method==='GET' && $path==='/v1/invoices') {
    $rows=[];foreach(glob($dir.'/in_*.json') as $file) {
        $row=json_decode(file_get_contents($file),true);
        if(($row['parent']['subscription_details']['subscription'] ?? '')!==($_GET['subscription'] ?? ''))continue;
        if(isset($_GET['status']) && $row['status']!==$_GET['status'])continue;
        $rows[]=$row;
    }
    reply(200,['object'=>'list','data'=>$rows,'has_more'=>false]);
}
if($method==='GET' && preg_match('#^/v1/(?:prices|customers|checkout/sessions|subscriptions|invoices)/([A-Za-z0-9_]+)$#D',$path,$m)) {
    $file=$dir.'/'.$m[1].'.json';if(is_file($file))reply(200,json_decode(file_get_contents($file),true));
}
reply(404,['error'=>'not_found']);
