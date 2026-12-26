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
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
# Every git command runs in the new repository, not in this one: there actions/checkout has set its
# own Authorization header, and GitHub refuses a request that carries two.
git -C "$work" init -q -b main
if ! git -C "$work" ls-remote "$remote" >/dev/null; then
  echo "::error::$repo does not exist, or the App cannot read it; the site was not published."
  exit 1
fi
mkdir -p "$work/.github/workflows"
cp "$here/org-site/README.md" "$work/"
cp "$here/org-site/pages.yml" "$work/.github/workflows/"
cp -R "$site" "$work/site"
git -C "$work" add -A
git -C "$work" -c user.name="porism-library-bot" -c user.email="porism-library-bot@users.noreply.github.com" \
  commit -q -m "Publish the site from porism-catalog${GITHUB_SHA:+@${GITHUB_SHA:0:7}}"
git -C "$work" push -q --force "$remote" main
echo "Published the site to $repo"
