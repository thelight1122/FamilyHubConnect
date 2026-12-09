#!/usr/bin/env bash
# Meal Planner and Shopping List: adults plan meals, children request items,
# adults approve, anyone ticks off; AI meal ideas through a (fake) Ollama.
source "$(dirname "$0")/lib.sh"
items() { php -r 'echo implode("|",array_map(fn($i)=>$i["name"].":".$i["status"],json_decode($argv[1],true)["shopping"]??[]));' "$BODY"; }
itemid() { sql "select id from fhc_shopping_items where name='$1'"; }

echo "A family: parent, two children, and a stranger"
req parent POST /api/auth/signup '{"email":"mealparent@test.local","password":"parentpass1","displayName":"Parent"}'
req parent POST /api/family '{"name":"Meal Family","displayName":"Parent"}'
req parent POST /api/family/children/login '{"displayName":"Kid","username":"kid.meal","password":"kidpass123","confirmed13":true}'
req kid POST /api/auth/login '{"identifier":"kid.meal","password":"kidpass123"}'
req parent POST /api/family/children/login '{"displayName":"Sib","username":"sib.meal","password":"sibpass123","confirmed13":true}'
req sib POST /api/auth/login '{"identifier":"sib.meal","password":"sibpass123"}'
req stranger POST /api/auth/signup '{"email":"mealstranger@test.local","password":"strangerpw1","displayName":"Stranger"}'
req stranger POST /api/family '{"name":"Other Meal Family","displayName":"Stranger"}'

echo "Meal plan"
req kid POST /api/family/meals '{"date":"2027-02-01","slot":"dinner","title":"Pizza"}'
check "a child cannot plan meals" 403 "$STATUS"
req parent POST /api/family/meals '{"date":"2027-02-01","slot":"brunch","title":"Eggs"}'
check "an unknown slot is refused" 400 "$STATUS"
req parent POST /api/family/meals '{"date":"2027-02-01","slot":"dinner","title":"Tacos","ingredients":"tortillas\nbeans"}'
check "an adult plans dinner" 200 "$STATUS"
MEAL=$(jget id)
req kid GET '/api/family/meals?from=2027-02-01'
check "the child sees the plan" Tacos "$(jget meals.0.title)"
check "ingredients come back" $'tortillas\nbeans' "$(jget meals.0.ingredients)"
req stranger GET '/api/family/meals?from=2027-02-01'
check "another family sees no meals" "[]" "$(jget meals)"
req stranger DELETE "/api/family/meals/$MEAL"
check "another family cannot remove it" 404 "$STATUS"

echo "Shopping list"
req kid POST /api/family/shopping '{"name":"Shampoo"}'
check "a child's item is a request" requested "$(jget status)"
req parent POST /api/family/shopping '{"name":"Milk","quantity":"2 gal"}'
check "an adult's item goes on the list" needed "$(jget status)"
req parent POST /api/family/shopping '{"names":["tortillas","beans",""]}'
check "a meal's ingredients add at once" 2 "$(jget added)"
req kid GET /api/family/meals
check "requests first, then the list A to Z" "Shampoo:requested|beans:needed|Milk:needed|tortillas:needed" "$(items)"
req kid POST "/api/family/shopping/$(itemid Shampoo)/bought" ''
check "a request cannot be ticked off yet" 409 "$STATUS"
req sib DELETE "/api/family/shopping/$(itemid Shampoo)"
check "another child cannot remove Kid's request" 403 "$STATUS"
req kid POST "/api/family/shopping/$(itemid Shampoo)/approve" ''
check "a child cannot approve" 403 "$STATUS"
req parent POST "/api/family/shopping/$(itemid Shampoo)/approve" ''
check "an adult approves it" 200 "$STATUS"
req kid DELETE "/api/family/shopping/$(itemid Shampoo)"
check "an approved item is now for adults to remove" 403 "$STATUS"
req kid POST "/api/family/shopping/$(itemid Milk)/bought" ''
check "anyone ticks an item off" 200 "$STATUS"
req parent POST "/api/family/shopping/$(itemid Milk)/unbought" ''
check "and can untick it" 200 "$STATUS"
req parent DELETE "/api/family/shopping/$(itemid beans)"
check "an adult removes an item" 200 "$STATUS"
req stranger POST "/api/family/shopping/$(itemid Milk)/bought" ''
check "another family cannot touch the list" 404 "$STATUS"
req kid POST /api/family/shopping '{"name":"   "}'
check "an empty item is refused" 400 "$STATUS"

echo "AI meal ideas"
req kid GET /api/family/meals
check "the app is told the AI is connected" true "$(jget ai_connected)"
req kid POST /api/family/meals/ideas '{"mode":"pantry","ingredients":"rice, eggs, peas"}'
check "a child can ask what to make" 200 "$STATUS"
check "the answer comes from the configured model, thinking removed" "FAKE(gemma3:1b): We have: rice, eggs, peas" "$(jget text | head -1)"
req parent POST /api/family/meals/ideas '{"mode":"week"}'
check "an adult asks for a week" 200 "$STATUS"
req parent POST /api/family/meals/ideas '{"mode":"pantry","ingredients":""}'
check "pantry mode needs ingredients" 400 "$STATUS"
touch "$FAKE_AI_DOWN"
req parent POST /api/family/meals/ideas '{"mode":"week"}'
check "a broken model gives a clear error" 502 "$STATUS"
rm -f "$FAKE_AI_DOWN"

finish
