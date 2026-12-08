#!/usr/bin/env bash
# Creator Studio: photo and voice posts stored in private media, polls, votes and
# likes. Only members of the family can read the posts or open the files.
# Run through run.sh (it sets MEDIA_DIR, the private media folder).
source "$(dirname "$0")/lib.sh"
FILES=$(mktemp -d)
# A real 1x1 PNG, an MP3 (ID3 header), a text file named .png, and a file over the 200 KB test limit.
php -r 'file_put_contents($argv[1], base64_decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="));' "$FILES/pic.png"
php -r 'file_put_contents($argv[1], "ID3\x03\x00\x00\x00\x00\x00\x00" . str_repeat("\xFF\xFB\x90\x00" . str_repeat("\x00", 413), 4));' "$FILES/memo.mp3"
echo "not a photo" > "$FILES/fake.png"
php -r 'file_put_contents($argv[1], base64_decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==") . str_repeat("\0", 300000));' "$FILES/big.png"

# upload ACTOR KIND FILE [CAPTION] -> multipart POST to /api/family/creator/media; sets STATUS and BODY.
upload() {
  STATUS=$(curl -s -o "$TMPBODY" -w '%{http_code}' -X POST "$BASE/api/family/creator/media" \
    -H "Cookie: fhc_test_session=${TOK[$1]}" -H "X-CSRF-Token: ${CSRF[$1]}" \
    --form-string "kind=$2" --form-string "caption=${4:-}" --form-string "durationSeconds=7" -F "file=@$3")
  BODY=$(cat "$TMPBODY")
}
# fetch ACTOR URL_PATH -> GET with the actor's cookie; prints "status content-type".
fetch() {
  curl -s -o /dev/null -w '%{http_code} %{content_type}' "$BASE$2" -H "Cookie: fhc_test_session=${TOK[$1]:-none}"
}

echo "A family and a stranger"
req parent POST /api/auth/signup '{"email":"studioparent@test.local","password":"parentpass1","displayName":"Parent"}'
req parent POST /api/family '{"name":"Studio Family","displayName":"Parent"}'
FAMILY_ID=$(jget family_id)
req parent POST /api/family/children/login '{"displayName":"Kid","username":"kid.studio","password":"kidpass123","confirmed13":true}'
req kid POST /api/auth/login '{"identifier":"kid.studio","password":"kidpass123"}'
check "child signs in" 200 "$STATUS"
req stranger POST /api/auth/signup '{"email":"studiostranger@test.local","password":"strangerpw1","displayName":"Stranger"}'
req stranger POST /api/family '{"name":"Other Studio Family","displayName":"Stranger"}'

echo "Health reports media storage"
req parent GET /api/health
check "storage folder writable" true "$(jget media.root_writable)"
check "fileinfo loaded" true "$(jget media.fileinfo_loaded)"

echo "Photo and voice posts"
upload kid photo "$FILES/pic.png" "Our dog"
check "child posts a photo" 201 "$STATUS"
upload kid photo "$FILES/fake.png"
check "a text file named .png is refused" 415 "$STATUS"
upload kid voice "$FILES/pic.png"
check "a photo cannot be a voice memo" 415 "$STATUS"
upload kid photo "$FILES/big.png"
check "a file over the limit is refused" 413 "$STATUS"
sleep 1 # newest first: keep the two posts in different seconds
upload parent voice "$FILES/memo.mp3"
check "parent posts a voice memo" 201 "$STATUS"
check "two files stored, both in the family's folder" 2 "$(ls "$MEDIA_DIR/$FAMILY_ID" | wc -l | tr -d ' ')"

req kid GET /api/family/creator
check "family reads the posts" 200 "$STATUS"
VOICE_PATH=$(jget posts.0.media_path)
PHOTO_PATH=$(jget posts.1.media_path)
check "voice memo duration kept" 7 "$(jget posts.0.duration_seconds)"
check "photo caption kept" "Our dog" "$(jget posts.1.caption)"
PHOTO_ID=${PHOTO_PATH#*/}
check "media path is family/id" "$FAMILY_ID" "${PHOTO_PATH%%/*}"

echo "Opening media"
check "a family member opens the photo" "200 image/png" "$(fetch parent "/api/family/media/$PHOTO_ID")"
check "a family member opens the voice memo" "200 audio/mpeg" "$(fetch kid "/api/family/media/${VOICE_PATH#*/}")"
check "another family cannot open it" 404 "$(fetch stranger "/api/family/media/$PHOTO_ID" | cut -d' ' -f1)"
check "signed out cannot open it" 401 "$(curl -s -o /dev/null -w '%{http_code}' "$BASE/api/family/media/$PHOTO_ID")"
req stranger GET /api/family/creator
check "another family sees no posts" "[]" "$(jget posts)"

echo "Polls, votes and likes"
req parent POST /api/family/creator/polls '{"question":"Pizza or tacos?","options":["Pizza"]}'
check "a poll needs two options" 400 "$STATUS"
req parent POST /api/family/creator/polls '{"question":"Pizza or tacos?","options":["Pizza"," ","Tacos"]}'
check "parent publishes a poll" 201 "$STATUS"
POLL=$(jget id)
req kid GET /api/family/creator
OPT1=$(php -r 'foreach(json_decode($argv[1],true)["options"] as $o) if($o["position"]===0) echo $o["id"];' "$BODY")
OPT2=$(php -r 'foreach(json_decode($argv[1],true)["options"] as $o) if($o["position"]===1) echo $o["id"];' "$BODY")
check "blank option dropped" 2 "$(php -r 'echo count(json_decode($argv[1],true)["options"]);' "$BODY")"
req kid POST "/api/family/creator/posts/$POLL/vote" "{\"optionId\":\"$OPT1\"}"
check "child votes" 200 "$STATUS"
req kid POST "/api/family/creator/posts/$POLL/vote" "{\"optionId\":\"$OPT2\"}"
check "voting again changes the vote" "1 $OPT2" "$(sql "select count(*), max(option_id) from fhc_poll_votes where post_id='$POLL'" | tr '\t' ' ')"
req kid POST "/api/family/creator/posts/$POLL/vote" '{"optionId":"nope"}'
check "unknown option refused" 400 "$STATUS"
req stranger POST "/api/family/creator/posts/$POLL/vote" "{\"optionId\":\"$OPT1\"}"
check "another family cannot vote" 404 "$STATUS"

PHOTO_POST=$(sql "select id from fhc_creator_posts where kind='photo'")
req parent POST "/api/family/creator/posts/$PHOTO_POST/like" '{"liked":true}'
req parent POST "/api/family/creator/posts/$PHOTO_POST/like" '{"liked":true}'
check "liking twice counts once" 1 "$(sql "select count(*) from fhc_post_likes where post_id='$PHOTO_POST'")"
req parent POST "/api/family/creator/posts/$PHOTO_POST/like" '{"liked":false}'
check "unlike" 0 "$(sql "select count(*) from fhc_post_likes where post_id='$PHOTO_POST'")"

rm -r "$FILES"
finish
