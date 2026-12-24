---
description: Gemini API model routing and Interactions API conventions for DigestPDF.
---
# Gemini API Rules

- Use the `google-genai` Interactions API (`client.interactions.create`) for all new LLM calls, and close clients with `with genai.Client() as client:`.
- Default model: `gemini-helium`. Bulk eval/brief model: `gemini-3.5-flash-lite`.
- Never call deprecated models: `gemini-2.5-flash`, `gemini-2.5-pro`, `gemini-4-argon`, or `imagen-4.0-generate`.
- Use top-level `response_format` with `mime_type: "application/json"` and `Model.model_json_schema()` for structured outputs—do not strip markdown fences by regex.
- Keep direct PDF summarization requests single-turn (do not chain `previous_interaction_id` over Files API uploaded PDFs). Clean up temporary Files API uploads via `client.files.delete(name=...)`.
- Never put API keys or inline tokens inside prompts, config JSON, or scripts.

