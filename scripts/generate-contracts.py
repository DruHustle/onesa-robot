"""Export source-owned simulator schema, never runtime data or real credentials."""

import asyncio
import json
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root / "onesa-ai-robot-backend"))
from robot_api import humanoid, inspection
from robot_api.main import Settings, create_app
from robot_api.security import password_hash

config = Settings(
    operator_password_hash=password_hash("contract-export-test-only", "0" * 32)
)
app = create_app(config)
schema = app.openapi()
target = root / "onesa-ai-robot-frontend/contracts/openapi.json"
target.parent.mkdir(exist_ok=True)
target.write_text(json.dumps(schema, indent=2, sort_keys=True) + "\n")

# The public sample-data demo shows the same catalogue, steps and joint tree as
# the simulator. These are fixed product definitions, not operator records.
catalog = next(
    route.endpoint
    for route in app.routes
    if getattr(route, "path", "") == "/api/v1/missions/catalog"
)
reference = {
    "catalog": asyncio.run(catalog(operator={})),
    "humanoid": humanoid.Model().model_dump(mode="json"),
    "skills_sha256": inspection.skill_digest(),
    "steps": [step.model_dump(mode="json") for step in inspection.STEPS],
}
target = root / "onesa-ai-robot-frontend/public/demo-app/reference.js"
target.parent.mkdir(exist_ok=True)
target.write_text(
    "// Generated from the simulator source by scripts/generate-contracts.py.\n"
    f"export default {json.dumps(reference, ensure_ascii=False, sort_keys=True)};\n"
)
print("Exported versioned simulation contract without opening a database.")
