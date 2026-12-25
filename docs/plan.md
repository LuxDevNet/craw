# Craw distribution

```json
{
  "config": {
    "version": "v1",
    "type": "plan_based_execution",
    "time_unit": "seconds",
    "size": "mid",
    "preset": "mid",
    "gates": 4,
    "required_sum_keys": [
      "initial_plan_read",
      "phases_total",
      "final_test",
      "executive_summary"
    ],
    "phases": [
      1,
      2
    ]
  },
  "time": {
    "preset_totals": {
      "short": 300,
      "mid": 600,
      "long": 780
    },
    "hard_time_limit": 600,
    "initial_plan_read": 60,
    "phases_total": 450,
    "final_test": 70,
    "executive_summary": 20
  },
  "policy": {
    "gate_policy": "fail_closed",
    "min_required_gates": 4,
    "overrun_buffer": 0,
    "overrun_action": "cut_scope",
    "gate_zero_state": 98870,
    "gate_zero_value": 98870
  }
}
```

Three concurrent owners handle the Rust client, installed adapters and onboarding. The integration owner verifies registry versions, tests, artifacts and post-publication hashes. One controlled retry per failing gate. Stop publication on mismatch.
