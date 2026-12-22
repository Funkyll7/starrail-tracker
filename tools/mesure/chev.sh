cd "$(dirname "$0")/../.."
for T in '["kafka","hysilens","blackswan","gallagher"]' '["phainon","robin","sunday","danhengpermansorterrae"]' '["silverwolflv999","aha","yaoguang","aventurine"]'; do
 echo "$T"; N=${N:-8} node tools/mesure/calarb.mjs ombre 3022 "[null,null,$T]" 1,1.1 stellaire 2>&1 | tail -3
done
