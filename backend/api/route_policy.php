<?php
declare(strict_types=1);

function pc_legacy_action_enabled(string $action, array $config): bool
{
    $enabledActions = $config['enabled_legacy_actions'] ?? null;
    if (!is_array($enabledActions) || !array_is_list($enabledActions)) {
        return false;
    }

    foreach ($enabledActions as $enabledAction) {
        if (!is_string($enabledAction) || preg_match('/^[a-z][a-z0-9-]{0,63}$/', $enabledAction) !== 1) {
            return false;
        }
    }

    return in_array($action, $enabledActions, true);
}
