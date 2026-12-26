#!/usr/bin/env bash
# Put the built site in the organization's own Pages repository (org_site in site.yml), which
# GitHub serves at the top of the organization's address.  Each publish is one new commit that
# replaces the last, so the repository never grows.
#   GH_TOKEN=... scripts/publish-org-site.sh <owner/repo> <built site>
# ORG_SITE_REMOTE replaces the GitHub address, for a trial run.
set -euo pipefail
repo=$1 site=$2
here=$(cd "$(dirname "$0")" && pwd)
remote=${ORG_SITE_REMOTE:-https://github.com/$repo.git}
if [ -n "${GH_TOKEN:-}" ]; then
  # In the environment, not on the command line, so that no log or process list shows it.
  export GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=http.https://github.com/.extraheader
  GIT_CONFIG_VALUE_0="Authorization: Basic $(printf 'x-access-token:%s' "$GH_TOKEN" | base64 -w0)"
  export GIT_CONFIG_VALUE_0
fi
export GIT_TERMINAL_PROMPT=0
[ -s "$site/index.html" ] || { echo "::error::$site has no index.html; not publishing it"; exit 1; }
if ! git ls-remote "$remote" >/dev/null 2>&1; then
  echo "::notice::$repo does not exist yet, or the App cannot read it; the top-level site was not published."
  exit 0
fi
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/.github/workflows"
cp "$here/org-site/README.md" "$work/"
cp "$here/org-site/pages.yml" "$work/.github/workflows/"
cp -R "$site" "$work/site"
git -C "$work" init -q -b main
git -C "$work" add -A
git -C "$work" -c user.name="porism-library-bot" -c user.email="porism-library-bot@users.noreply.github.com" \
  commit -q -m "Publish the site from porism-catalog${GITHUB_SHA:+@${GITHUB_SHA:0:7}}"
git -C "$work" push -q --force "$remote" main
echo "Published the site to $repo"
