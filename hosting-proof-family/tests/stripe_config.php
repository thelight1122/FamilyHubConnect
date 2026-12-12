<?php
declare(strict_types=1);
require __DIR__.'/../deploy/cpanel-staging/api/stripe.php';
$cfg=['app_origin'=>'https://staging.test','stripe'=>['secret_key'=>'rk_test_'.bin2hex(random_bytes(16)),
    'webhook_secret'=>'whsec_'.bin2hex(random_bytes(16)),'account_id'=>'acct_Test','managed_payments'=>true,'tax_code'=>'txcd_10103000',
    'api_version'=>'2026-11-18.endive',
    'prices'=>['monthly'=>'price_Monthly','yearly'=>'price_Yearly'],
    'success_url'=>'https://staging.test/more/subscription?checkout=success','cancel_url'=>'https://staging.test/more/subscription?checkout=cancel']];
$n=0;
function check(bool $value,string $name): void {global $n;if(!$value)throw new RuntimeException($name);$n++;}
check(fhc_stripe_cfg($cfg)!==null,'valid config');
foreach(['secret_key'=>'','webhook_secret'=>'','account_id'=>'bad','api_version'=>'old','prices'=>[],
    'success_url'=>'http://staging.test/','cancel_url'=>'https://foreign.test/'] as $key=>$value){$bad=$cfg;$bad['stripe'][$key]=$value;check(fhc_stripe_cfg($bad)===null,'reject '.$key);}
$bad=$cfg;$bad['stripe']['secret_key']='rk_live_'.bin2hex(random_bytes(16));check(fhc_stripe_cfg($bad)===null,'live requires explicit activation review');
$bad=$cfg;$bad['stripe']['prices']['yearly']='price_Monthly';check(fhc_stripe_cfg($bad)===null,'duplicate prices rejected');
$bad=$cfg;$bad['stripe']['test_api_base']='http://127.0.0.1:8096/v1';check(fhc_stripe_cfg($bad)['api_base']==='https://api.stripe.com/v1','production cannot redirect key to test host');
$bad['app_env']='mariadb-api-test';check(fhc_stripe_cfg($bad)['api_base']==='http://127.0.0.1:8096/v1','isolated test host allowed');
$bad['stripe']['test_api_base']='http://evil.test/v1';check(fhc_stripe_cfg($bad)['api_base']==='https://api.stripe.com/v1','fake-host override cannot exfiltrate key');
$bad=$cfg;$bad['stripe']['success_url']='https://user@staging.test/';check(fhc_stripe_cfg($bad)===null,'return URL credentials rejected');
$bad=$cfg;$bad['stripe']['managed_payments']=false;check(fhc_stripe_cfg($bad)===null,'MP config required');
$bad=$cfg;unset($bad['stripe']['tax_code']);check(fhc_stripe_cfg($bad)===null,'category required');
$encoded=fhc_stripe_form(['managed_payments'=>['enabled'=>true],'nested'=>[false,true],'quantity'=>1]);
parse_str($encoded,$roundtrip);
check(str_contains($encoded,'managed_payments%5Benabled%5D=true'),'literal boolean on wire');
check($roundtrip['managed_payments']['enabled']==='true' && $roundtrip['nested']===['false','true'] && $roundtrip['quantity']==='1','nested bool roundtrip');
foreach([[],['managed_payments'=>['enabled'=>false]],['managed_payments'=>['enabled'=>true],'automatic_tax'=>['enabled'=>true,'liability'=>['type'=>'self']]]] as $object)check(!fhc_stripe_managed($object),'reject non-MP provenance');
echo "PASS Stripe config cases=$n\n";
