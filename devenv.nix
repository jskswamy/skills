{ pkgs, ... }:

let
  # GitHub releases for promptfoo ship no prebuilt assets (npm-only); wrap the
  # pinned official npm distribution so we get 0.127.0 with only the Node runtime.
  promptfoo = pkgs.writeShellScriptBin "promptfoo" ''
    exec env npm_config_loglevel=error PROMPTFOO_DISABLE_TELEMETRY=1 \
      ${pkgs.nodejs}/bin/npx --yes promptfoo@0.127.0 "$@"
  '';
in
{
  env.PROMPTFOO_DISABLE_TELEMETRY = "1";

  packages =
    (with pkgs; [
      nodejs
      shellcheck
      typos
      git-cliff
      jq
      gomplate
    ])
    ++ [ promptfoo ];

  git-hooks.hooks = {
    # Nix
    nixfmt.enable = true;
    statix.enable = true;
    deadnix = {
      enable = true;
      settings.edit = true;
      settings.noLambdaPatternNames = true;
    };

    # Shell
    shellcheck.enable = true;

    # Spell checking
    typos.enable = true;

    # Secrets
    trufflehog.enable = true;

    # General
    check-yaml.enable = true;
    trim-trailing-whitespace.enable = true;

    # Changelog check (warns on pre-push if unreleased changes exist)
    changelog-check = {
      enable = true;
      name = "changelog-check";
      entry = "${pkgs.writeShellScript "changelog-check" ''
        if command -v git-cliff &> /dev/null; then
          count=$(git-cliff --unreleased --context 2>/dev/null | ${pkgs.jq}/bin/jq -r '.[0].commits | length' 2>/dev/null || echo "0")
          if [ "$count" -gt 0 ]; then
            echo "Warning: $count unreleased commit(s). Consider running 'git cliff -o CHANGELOG.md'"
          fi
        fi
        exit 0
      ''}";
      language = "system";
      pass_filenames = false;
      stages = [ "pre-push" ];
    };

    # Skill security audit (-p = project mode so .skillshare/audit-rules.yaml loads)
    skillshare-audit = {
      enable = true;
      name = "skillshare-audit";
      # skillshare is not packaged in the dev shell: skip with a message when absent
      entry = "sh -c 'command -v skillshare >/dev/null || { echo \"skillshare not installed; skipping skill audit\"; exit 0; }; skillshare audit -p ./skills -T high --no-tui -y'";
      language = "system";
      pass_filenames = false;
      stages = [ "pre-push" ];
    };
  };
}
