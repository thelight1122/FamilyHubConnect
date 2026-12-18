#!/usr/bin/env bash
# Photos on Timeline memories and Team Chat messages, stored in private media and
# opened only by the family. Run through run.sh (it sets MEDIA_DIR).
source "$(dirname "$0")/lib.sh"
FILES=$(mktemp -d)
php -r 'file_put_contents($argv[1], base64_decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="));' "$FILES/pic.png"
echo "not a photo" > "$FILES/fake.png"

# form ACTOR PATH FILE FIELD=VALUE... -> multipart POST; sets STATUS and BODY.
form() {
  local u=$1 p=$2 file=$3; shift 3
  local args=(-s -o "$TMPBODY" -w '%{http_code}' -X POST "$BASE$p" -H "Cookie: fhc_test_session=${TOK[$u]}" -H "X-CSRF-Token: ${CSRF[$u]}")
  local kv; for kv in "$@"; do args+=(--form-string "$kv"); done
  [[ -n "$file" ]] && args+=(-F "file=@$file")
  STATUS=$(curl "${args[@]}"); BODY=$(cat "$TMPBODY")
}
fetch() { curl -s -o /dev/null -w '%{http_code}' "$BASE$2" -H "Cookie: fhc_test_session=${TOK[$1]:-none}"; }

echo "A family with a team, and a stranger"
req parent POST /api/auth/signup '{"email":"mediaparent@test.local","password":"parentpass1","displayName":"Parent"}'
req parent POST /api/family '{"name":"Media Family","displayName":"Parent"}'
FAMILY_ID=$(jget family_id)
req parent POST /api/family/sports/team '{"name":"Tigers","league":"U12"}'
TEAM=$(jget id)
req stranger POST /api/auth/signup '{"email":"mediastranger@test.local","password":"strangerpw1","displayName":"Stranger"}'
req stranger POST /api/family '{"name":"Other Media Family","displayName":"Stranger"}'
check "team created" 201 "$STATUS"

echo "Timeline photos"
form parent /api/family/timeline "$FILES/pic.png" kind=memory title=Beach body=Fun occurredOn=2026-07-04
check "a family memory takes a photo" 201 "$STATUS"
form parent /api/family/timeline "$FILES/pic.png" kind=journal title=Diary isPrivate=true occurredOn=2026-07-04
check "a private journal cannot have a photo" 400 "$STATUS"
form parent /api/family/timeline "$FILES/fake.png" kind=memory title=Fake occurredOn=2026-07-04
check "a fake photo is refused" 415 "$STATUS"
req parent POST /api/family/timeline '{"kind":"milestone","title":"No photo","occurredOn":"2026-07-05"}'
check "entries without photos still save" 201 "$STATUS"
req parent GET /api/family/timeline
PHOTO=$(php -r 'foreach(json_decode($argv[1],true)["entries"] as $e) if($e["title"]==="Beach") echo $e["photo_path"];' "$BODY")
check "memory has a family photo path" "$FAMILY_ID" "${PHOTO%%/*}"
check "family opens the timeline photo" 200 "$(fetch parent "/api/family/media/${PHOTO#*/}")"
check "another family cannot" 404 "$(fetch stranger "/api/family/media/${PHOTO#*/}")"
M="/api/family/media/${PHOTO#*/}"
HDR=$(curl -s -D - -o /dev/null "$BASE$M" -H "Cookie: fhc_test_session=${TOK[parent]}" | tr -d '\r')
check "photos must be revalidated, never replayed from cache" 1 "$(grep -ci '^cache-control: private, no-cache$' <<<"$HDR")"
check "photos carry an ETag" "\"${PHOTO#*/}\"" "$(sed -n 's/^[Ee][Tt]ag: //p' <<<"$HDR")"
ifnm() { curl -s -o /dev/null -w '%{http_code}' "$BASE$M" -H "Cookie: fhc_test_session=${TOK[$1]:-none}" -H "If-None-Match: \"${PHOTO#*/}\""; }
check "the family revalidates to 304" 304 "$(ifnm parent)"
check "another family revalidating still gets 404" 404 "$(ifnm stranger)"
check "signed out revalidating gets 401" 401 "$(ifnm nobody)"

echo "Team Chat photos"
form parent /api/family/sports/message "$FILES/pic.png" "teamId=$TEAM" body=
check "a photo with no text sends" 201 "$STATUS"
form parent /api/family/sports/message "" "teamId=$TEAM" body=
check "an empty message is refused" 400 "$STATUS"
req parent POST /api/family/sports/message "{\"teamId\":\"$TEAM\",\"body\":\"Game at 5\"}"
check "text messages still send" 201 "$STATUS"
req stranger POST /api/family/sports/message "{\"teamId\":\"$TEAM\",\"body\":\"hi\"}"
check "another family cannot post to the team" 404 "$STATUS"
req parent GET /api/family/sports
ATT=$(php -r 'foreach(json_decode($argv[1],true)["messages"] as $m) if($m["attachment_path"]) echo $m["attachment_path"];' "$BODY")
check "message has a family attachment path" "$FAMILY_ID" "${ATT%%/*}"
check "family opens the chat photo" 200 "$(fetch parent "/api/family/media/${ATT#*/}")"
check "two photos stored" 2 "$(ls "$MEDIA_DIR/$FAMILY_ID" | wc -l | tr -d ' ')"

rm -r "$FILES"
finish
