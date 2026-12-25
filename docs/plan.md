# Execution plan

```json
{
  "config": {
    "version": "v1",
    "type": "plan_based_execution",
    "time_unit": "seconds",
    "size": "long",
    "preset": "long",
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
      "mid": 420,
      "long": 780
    },
    "hard_time_limit": 780,
    "initial_plan_read": 60,
    "phases_total": 600,
    "final_test": 100,
    "executive_summary": 20
  },
  "policy": {
    "gate_policy": "fail_closed",
    "min_required_gates": 4,
    "overrun_buffer": 0,
    "overrun_action": "cut_scope",
    "gate_zero_state": 20124,
    "gate_zero_value": 20124
  }
}
```

Phase 1, 300 seconds. Parallel independent ownership of site and Ludvig, Rust companion, adapter layer and direct transport. Phase 2, 300 seconds. Integrate interfaces, verify contracts and run build checks. Gates cover source inventory, direct extraction, interface checks and package integrity. No automatic release.
