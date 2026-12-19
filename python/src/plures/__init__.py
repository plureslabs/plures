"""Plures: human judgment as an API for AI agents.

Send a decision to ID verified people and get their consensus back.
Python 3.8+, standard library only. Docs: https://plures.si/docs
"""
import hashlib
import hmac
import json
import os
import time
import urllib.error
import urllib.parse
import urllib.request

__version__ = "1.36.0"

_UNSET = object()  # a keyword argument left out, as opposed to None
__all__ = ["Plures", "PluresError", "PaymentRequiredError", "verify_webhook", "__version__"]


class PluresError(Exception):
    def __init__(self, message, status, type_):
        super().__init__(message)
        self.status = status
        self.type = type_


class PaymentRequiredError(PluresError):
    """Preview. A keyless request needs payment with x402 and no payment function was given.

    accepts holds the x402 payment requirements (USDC on Base) for your wallet to pay.
    """

    def __init__(self, message, accepts, x402_version=1):
        super().__init__(message, 402, "payment_required")
        self.accepts = accepts
        self.x402_version = x402_version


class Plures:
    def __init__(self, api_key=None, base_url=None, timeout=30, app=None, payment=None):
        """payment (preview): a function that takes the x402 payment requirements and
        returns the base64 X-PAYMENT header your wallet signs. With it you can pay per
        decision in USDC instead of using an API key; available when x402 is enabled on
        the server."""
        api_key = api_key or os.environ.get("PLURES_API_KEY")
        self.payment = payment
        self._receipts = {}
        if not api_key and not payment:
            raise ValueError("Pass your Plures API key, or set PLURES_API_KEY. Get a free test key at https://plures.si/signup")
        base_url = base_url or os.environ.get("PLURES_BASE_URL") or "https://plures.si"
        self.api_key = api_key
        self.base = base_url.rstrip("/")
        self.timeout = timeout
        # The app tasks go to when they don't name one, like "support-agent".
        self.app = app or os.environ.get("PLURES_APP") or None

    def _req(self, method, path, body=None, headers=None):
        data = json.dumps(body).encode() if body is not None else None
        h = {"user-agent": "plures-python/" + __version__}
        if self.api_key:
            h["authorization"] = "Bearer " + self.api_key
        if data is not None:
            h["content-type"] = "application/json"
        if self.app and self.api_key:
            h["plures-app"] = self.app
        h.update(headers or {})
        for attempt in range(3):
            req = urllib.request.Request(self.base + path, data=data, method=method, headers=h)
            try:
                with urllib.request.urlopen(req, timeout=self.timeout) as r:
                    return json.loads(r.read() or b"{}")
            except urllib.error.HTTPError as e:
                if e.code >= 500 and attempt < 2:
                    time.sleep(0.5 * 2 ** attempt)
                    continue
                try:
                    payload = json.loads(e.read())
                except Exception:
                    payload = {}
                if e.code == 402 and isinstance(payload.get("accepts"), list):
                    raise PaymentRequiredError(payload.get("error") or "Payment required", payload["accepts"], payload.get("x402Version", 1))
                err = payload.get("error", {}) if isinstance(payload.get("error"), dict) else {}
                raise PluresError(err.get("message", "HTTP %d" % e.code), e.code, err.get("type", "api_error"))

    def create_task(self, question, options=None, idempotency_key=None, **fields):
        """Sends a question to verified people.

        options is required for checks and custom judgments. For a judgment task (no fixed
        right answer) pass kind="judgment" with format ("accept" default, "compare", "rate",
        "flaws", "signoff" or "custom"), rubric, compare={"a": ..., "b": ...} (each text or
        {"text", "image_url", "video_url", "audio_url", "media_seconds"}; a clip needs media_seconds) and reasons ("none", "sample" or "all"). The
        result adds contested, reasons, mean and spread (rate) and signoff (sign offs).

        fields: context, image_url, audio_url or video_url with media_seconds (1 to 180), sensitive, instructions, verifiers (odd, 1 to 9), max_verifiers,
        presence_check (default True), webhook_url, metadata, expires_in (seconds),
        escalate (send to your team when verifiers don't agree enough) and
        escalate_below (0 to 1), route ("team" skips verified people and goes straight to
        your team, $0.05 per internal vote live), category (matches your routing rules),
        team (the name of one of your teams), team_votes (how many of the team vote,
        majority decides), team_unanimous and app (which of your apps, like "support-agent";
        defaults to the client's app), and use_precedent (look in your judgment graph first:
        when people already settled cases like this one, the task comes back completed with
        decided_by "precedent" for $0.05 live, and one in ten still goes to people as an
        audit; not with route "team"), and fast (paid speed: served first and pushed at once,
        with a bonus for verifiers who answer within a minute; $0.10 more per answer live; not
        with route "team"). The result's decided_by is "verifiers", "team" or
        "precedent"; result["team"] has how your team voted, and task["precedent"] the
        settled past decisions behind a precedent call.

        Preview: with no API key and a payment function (x402 enabled on the server), a
        402 is paid in USDC and the request sent once more; the task then has a receipt.
        """
        body = dict(fields, question=question)
        if options is not None:
            body["options"] = options
        headers = {"idempotency-key": idempotency_key} if idempotency_key else {}
        try:
            return self._req("POST", "/api/v1/tasks", body, headers)
        except PaymentRequiredError as e:
            if self.api_key or not self.payment:
                raise
            task = self._req("POST", "/api/v1/tasks", body, dict(headers, **{"x-payment": self.payment(e.accepts)}))
            if task.get("receipt"):
                self._receipts[task["id"]] = task["receipt"]
            return task

    def create_audit(self, rows=None, kind="check", about=None, question=None, csv=None):
        """An audit: up to 50 decisions your agent already made, graded so you see which were
        wrong. The first one an account sends is free. Once it has finished you can send another,
        paid from your credit when it is sent: $0.20 a decision, or $0.50 for a judgment audit.
        One at a time (409 audit_in_progress); without enough credit it raises
        PaymentRequiredError. The result has paid, price_cents and mode: "people" (a panel answers
        every row) or "hybrid" (the system grades every row and one person reviews the ones it
        calls wrong, is unsure of, and a sample of the rest), with graded_by on each row.
        rows is a list of {"input": what the agent saw, "decision":
        what it did}, or pass csv with columns input and decision. kind "check" asks whether each
        call was right; "judgment" asks whether a customer would be happy with it. A person at
        Plures reviews it first, so status starts as in_review.
        The dashboard calls these the accuracy audit and the quality audit. Rows are text: a
        quality audit with images, video or audio is sent from the dashboard, not the API."""
        body = {k: v for k, v in {"rows": rows, "csv": csv, "kind": kind, "about": about, "question": question}.items() if v is not None}
        return self._req("POST", "/api/v1/audits", body)

    def get_audit(self, audit_id=None):
        """Your audit, with every row's verdict once people answer (the account's audit when no id)."""
        return self._req("GET", "/api/v1/audits" + ("/" + urllib.parse.quote(audit_id) if audit_id else ""))

    def ask_pulse(self, question, context=None, category=None, policy=None, client=None, options=None, app=None):
        """Plures Pulse, our LLM as a judge, decides a judgment call the way your team would.
        Returns a dict with decision ("approve", "edit", "reject" or "ask_person"), amount (the
        corrected amount on an edit), explanation, unsure, engine, rule_used, precedents_used,
        playbook_used and charged_cents. Pulse reads your written policy (if you send it), your
        team's closest past decisions, your playbook and the rules it learned from them. Call it
        right before your agent acts. When unsure is True, send the case to people with verify();
        their answer teaches Pulse. Answers in about three seconds. $0.03 per live decision after
        your first 500; free with a test key."""
        body = {k: v for k, v in {"question": question, "context": context, "category": category, "policy": policy,
                                  "client": client, "options": options, "app": app}.items() if v is not None}
        return self._req("POST", "/api/v1/pulse", body)

    def find_precedents(self, question, context=None, category=None, app=None, options=None, limit=None):
        """Searches your judgment graph: the closest past decisions people made for you on cases
        like this one, in this key's mode. Free. suggestion is set only when several close cases
        with the same options were all decided the same way with strong agreement. To have a task
        decided by precedent when it's settled, send create_task(..., use_precedent=True)."""
        body = {k: v for k, v in {"question": question, "context": context, "category": category, "app": app, "options": options, "limit": limit}.items() if v is not None}
        return self._req("POST", "/api/v1/precedents", body)

    def get_scorecard(self, app=None):
        """Is it working. The numbers from the Judgment graph page for this key's mode: accuracy,
        automation, clean (right the first time), false_alarms, time and cost, each with value, n
        (how many decisions it rests on), early (n under enough: a hint, not a fact), before and
        trend. Also settings (the account's precedent settings) and suggestion (a change Plures
        is proposing, or None). Free, and read only: a person changes settings and answers
        suggestions."""
        return self._req("GET", "/api/v1/scorecard" + ("?" + urllib.parse.urlencode({"app": app}) if app else ""))

    def get_standards(self, category=None, examples=None):
        """Standards (called Taste before 1.32): what a team wants its agents' work to look like. Returns the rules in force and
        recent examples for the category (plus those for all work), and guidance: the rules as
        text, ready to add to your agent's instructions. Free. The same for test and live keys."""
        q = {k: v for k, v in {"category": category, "examples": examples}.items() if v is not None}
        return self._req("GET", "/api/v1/standards" + ("?" + urllib.parse.urlencode(q) if q else ""))

    def record_feedback(self, category, verdict, score=None, note=None, subject_id=None, agent=None, outcome=None):
        """Plures Learn: keep what a person thought of your agent's work, so it improves. verdict is
        good, forgettable (fine but forgettable), redo or skip; score is 1 to 5. Put anything you
        measure in outcome (for example {"replies": 4}), and tag an experiment's work with
        outcome={"experiment": name, "arm": arm}. Free."""
        body = {k: v for k, v in {"category": category, "verdict": verdict, "score": score, "note": note,
                                  "subject_id": subject_id, "agent": agent, "outcome": outcome}.items() if v is not None}
        return self._req("POST", "/api/v1/feedback", body)

    def get_feedback(self, category=None, days=None):
        """How each category's work was judged lately: answers, avg_score, forgettable_rate, the latest
        notes, and taste (how well the taste model predicted the reviewers). Read it before your
        agent's next run. Free."""
        q = {k: v for k, v in {"category": category, "days": days}.items() if v is not None}
        return self._req("GET", "/api/v1/feedback" + ("?" + urllib.parse.urlencode(q) if q else ""))

    def rank_drafts(self, category, candidates, context=None):
        """Plures Learn: score 1 to 6 drafts ([{"id": ..., "text": ...}]) the way your reviewers have
        judged past work in this category. Show best to the person; when torn is True, ask them to
        pick between the top two instead."""
        body = {"category": category, "candidates": candidates}
        if context is not None:
            body["context"] = context
        return self._req("POST", "/api/v1/rank", body)

    def start_experiment(self, category, name, arms, hypothesis=None):
        """Plures Learn: start a controlled experiment with two to four arms (at most two run per
        category). Tag each piece of work's feedback with outcome={"experiment": name, "arm": arm}."""
        body = {"category": category, "name": name, "arms": arms}
        if hypothesis is not None:
            body["hypothesis"] = hypothesis
        return self._req("POST", "/api/v1/experiments", body)

    def list_experiments(self, category=None):
        """Experiments with results per arm, next_arm (the arm to use next) and the verdict. A winner
        is called only once every arm has enough answers and the gap is clear."""
        return self._req("GET", "/api/v1/experiments" + ("?" + urllib.parse.urlencode({"category": category}) if category else ""))

    def check_standards(self, draft=None, image_url=None, category=None, bending=None):
        """Holds a draft up against the team's rules and examples before a person sees it. Returns
        pass, the rules it breaks with the reason for each, and suggestions. checked False means
        nothing was assessed (no rules yet, or the check was unavailable): never treat that as
        approval. image_url is a public https PNG, JPEG, WebP or GIF up to 4 MB. category need not be
        exact or sent at all: Plures reads the draft and applies the rules of each category it is
        sure enough the draft belongs to; categories in the result lists which were applied.
        Each violation says whether the rule is hard or a preference; blocking is True when a hard
        rule is broken (never send that work on). bending is the rule_id that bend_standards told
        this work to break on purpose: breaking it is reported as bent and doesn't fail the check."""
        body = {k: v for k, v in {"draft": draft, "image_url": image_url, "category": category, "bending": bending}.items() if v is not None}
        return self._req("POST", "/api/v1/standards/check", body)

    def list_standards_rules(self, status=None, category=None):
        """status: active (default), proposed, declined, retired or all."""
        q = {k: v for k, v in {"status": status, "category": category}.items() if v is not None}
        return self._req("GET", "/api/v1/standards/rules" + ("?" + urllib.parse.urlencode(q) if q else ""))

    def add_standards_rule(self, text, category=None, firmness=None, explore_rate=None):
        """Adds a standing rule, in force at once. One plain sentence, up to 400 characters.
        firmness: "hard" (never bent) or "preference" (the default; a share of work tests the
        opposite). Left out, Plures decides from what the rule is about (money, facts, safety,
        the law: hard). explore_rate: for a preference, 0 to 0.5 (default 0.2)."""
        body = {k: v for k, v in {"text": text, "category": category, "firmness": firmness, "explore_rate": explore_rate}.items() if v is not None}
        return self._req("POST", "/api/v1/standards/rules", body)

    def set_standards_rule_firmness(self, rule_id, firmness, explore_rate=None):
        """Makes a rule "hard" or a "preference". Making it hard stops any test of it. Returns the
        rule with its latest test (status, verdict, follow, vary, winner)."""
        body = {k: v for k, v in {"firmness": firmness, "explore_rate": explore_rate}.items() if v is not None}
        return self._req("PATCH", "/api/v1/standards/rules/" + urllib.parse.quote(rule_id), body)

    def bend_standards(self, category, metric=None):
        """Call before your agent makes a piece of work: arm "follow" (as usual) or "vary" (break
        rule on purpose, as a test). Hard rules are never bent. On vary, pass bending=rule_id to
        check_standards, and report how each piece did with record_feedback(outcome={"experiment":
        ..., "arm": ..., "metrics": {metric: n}}). rule_id is None when nothing is being tested.
        When breaking the rule clearly does better, your team is asked to keep it or let it go."""
        body = {k: v for k, v in {"category": category, "metric": metric}.items() if v is not None}
        return self._req("POST", "/api/v1/standards/bend", body)

    def retire_standards_rule(self, rule_id):
        return self._req("DELETE", "/api/v1/standards/rules/" + urllib.parse.quote(rule_id))

    def list_standards_examples(self, category=None, limit=None):
        q = {k: v for k, v in {"category": category, "limit": limit}.items() if v is not None}
        return self._req("GET", "/api/v1/standards/examples" + ("?" + urllib.parse.urlencode(q) if q else ""))

    def add_standards_example(self, verdict, image_url=None, text=None, note=None, category=None):
        """Adds something the team likes or doesn't: verdict "like" or "dislike", with image_url
        or text, and an optional note on why. Plures describes and tags it shortly after."""
        body = {k: v for k, v in {"verdict": verdict, "image_url": image_url, "text": text, "note": note, "category": category}.items() if v is not None}
        return self._req("POST", "/api/v1/standards/examples", body)

    def remove_standards_example(self, example_id):
        return self._req("DELETE", "/api/v1/standards/examples/" + urllib.parse.quote(example_id))

    # Taste is now Standards. The old names keep working.
    def get_taste(self, category=None, examples=None):
        """Deprecated: use get_standards."""
        return self.get_standards(category, examples)

    def check_taste(self, draft=None, image_url=None, category=None):
        """Deprecated: use check_standards."""
        return self.check_standards(draft, image_url, category)

    def list_taste_rules(self, status=None, category=None):
        """Deprecated: use list_standards_rules."""
        return self.list_standards_rules(status, category)

    def add_taste_rule(self, text, category=None):
        """Deprecated: use add_standards_rule."""
        return self.add_standards_rule(text, category)

    def retire_taste_rule(self, rule_id):
        """Deprecated: use retire_standards_rule."""
        return self.retire_standards_rule(rule_id)

    def list_taste_examples(self, category=None, limit=None):
        """Deprecated: use list_standards_examples."""
        return self.list_standards_examples(category, limit)

    def add_taste_example(self, verdict, image_url=None, text=None, note=None, category=None):
        """Deprecated: use add_standards_example."""
        return self.add_standards_example(verdict, image_url, text, note, category)

    def remove_taste_example(self, example_id):
        """Deprecated: use remove_standards_example."""
        return self.remove_standards_example(example_id)

    def get_task(self, task_id, receipt=None):
        """receipt (preview): read a task paid with x402 without an API key. Remembered after create_task."""
        receipt = receipt or self._receipts.get(task_id)
        headers = {"x-payment-receipt": receipt} if receipt and not self.api_key else None
        return self._req("GET", "/api/v1/tasks/" + urllib.parse.quote(task_id), None, headers)

    def list_tasks(self, status=None, limit=None, starting_after=None, app=None):
        q = {k: v for k, v in {"status": status, "limit": limit, "starting_after": starting_after, "app": app}.items() if v is not None}
        return self._req("GET", "/api/v1/tasks" + ("?" + urllib.parse.urlencode(q) if q else ""))

    def get_test_mix(self):
        """Test keys only. How test tasks behave when they don't set metadata.test_outcome."""
        return self._req("GET", "/api/v1/test_mix")

    def set_test_mix(self, mix):
        """Test keys only. Shares that add up to 100, like {"unanimous": 70, "split": 20, "tie": 5, "expired": 5}.
        Test tasks without metadata.test_outcome draw from it, so a share goes to your team. None turns it off.
        A single task can override it with metadata={"test_mix": {...}}."""
        return self._req("PUT", "/api/v1/test_mix", {"mix": mix})

    def clear_test_mix(self):
        """Test keys only. Turns the test mix off, so test tasks come back unanimous."""
        return self._req("DELETE", "/api/v1/test_mix")

    def get_routing(self):
        """Your main team, named teams and rules by category."""
        return self._req("GET", "/api/v1/routing")

    def set_routing(self, team=None, groups=None, rules=None):
        """Sets where tasks go. What you pass replaces what's there; what you leave out stays.
        team: {"emails": [...], "escalate_below": 1, "votes": 3, "unanimous": False, "lead": "ops@acme.com", "passkey": True}
        groups: [{"name": "Finance", "emails": ["ap@acme.com", "cfo@acme.com"], "votes": 2, "lead": "controller@acme.com"}]
        rules: [{"category": "refunds", "route": "team", "group": "Finance"}]"""
        body = {k: v for k, v in {"team": team, "groups": groups, "rules": rules}.items() if v is not None}
        return self._req("PUT", "/api/v1/routing", body)

    def list_apps(self):
        """Your apps, the default first. Each agent you run can be its own app."""
        return self._req("GET", "/api/v1/apps")

    def create_app(self, name, id=None):
        """Creates an app. The id, like "support-agent", is made from the name if you leave it out."""
        return self._req("POST", "/api/v1/apps", {k: v for k, v in {"name": name, "id": id}.items() if v is not None})

    def get_app(self, app_id):
        return self._req("GET", "/api/v1/apps/" + urllib.parse.quote(app_id))

    def app_setup(self, app_id):
        """The setup plan `npx plures init` shows and applies: the checks that are turned on and where
        each goes ("checks"), how many more are suggested, the question people grade ("quality"),
        whether to log answers, and the same plan as Markdown instructions ("instructions").
        Reading it changes nothing."""
        return self._req("GET", "/api/v1/apps/" + urllib.parse.quote(app_id) + "/setup")

    def app_improve(self, app_id):
        """The improve plan `npx plures improve` shows and applies: what to change in the agent from
        your team's standards, your audit, and the questions people settled or split on
        ("findings", "counts"), what only you can do in the dashboard ("by_hand"), and the plan as
        Markdown instructions ("instructions", empty when there is nothing to change yet).
        Reading it changes nothing."""
        return self._req("GET", "/api/v1/apps/" + urllib.parse.quote(app_id) + "/improve")

    def update_app(self, app_id, name=None, id=None, default=None, archived=None, map_focus=_UNSET):
        """Renames an app, changes its id (its tasks move with it), makes it the default (default=True),
        or archives it (archived=True) and restores it (archived=False). map_focus (Map also) names the
        parts of the app the next map should look at too; map_focus=None clears it."""
        body = {k: v for k, v in {"name": name, "id": id, "default": default, "archived": archived}.items() if v is not None}
        if map_focus is not _UNSET:
            body["map_focus"] = map_focus
        return self._req("PATCH", "/api/v1/apps/" + urllib.parse.quote(app_id), body)

    def archive_app(self, app_id):
        """Keeps its tasks, ledger, map and grades readable, but it takes no new work and doesn't count toward the 25 app limit."""
        return self.update_app(app_id, archived=True)

    def restore_app(self, app_id):
        """Brings an archived app back into use."""
        return self.update_app(app_id, archived=False)

    def delete_app(self, app_id):
        """Deletes an app with no tasks. Archive one that has them."""
        return self._req("DELETE", "/api/v1/apps/" + urllib.parse.quote(app_id))

    def map_guide(self, app=None):
        """The steps a coding agent follows to map an app and draft its checks, as markdown. With an app,
        that app's guide: the same plus its Map also note."""
        if app:
            req = urllib.request.Request(self.base + "/api/v1/apps/" + urllib.parse.quote(app) + "/map_guide",
                                         headers={"Authorization": "Bearer " + self.api_key, "User-Agent": "plures-python/" + __version__})
            with urllib.request.urlopen(req, timeout=self.timeout) as r:
                return r.read().decode()
        with urllib.request.urlopen(self.base + "/api/v1/map_guide", timeout=self.timeout) as r:
            return r.read().decode()

    def add_check(self, app, at, title, question, options, route=None, why=None, show=None):
        """Adds your own check at any step of the map (at: the node id; options: the go ahead answer first).
        It goes live at once and stays when the app is mapped again."""
        body = {k: v for k, v in {"at": at, "title": title, "question": question, "options": options, "route": route, "why": why, "show": show}.items() if v is not None}
        return self._req("POST", "/api/v1/apps/" + urllib.parse.quote(app) + "/map/checkpoints", body)

    def map_versions(self, app, limit=None):
        """The kept versions of an app's map (the last 100), newest first: each new map and each change to a check."""
        return self._req("GET", "/api/v1/apps/" + urllib.parse.quote(app) + "/map/versions" + ("?limit=" + str(int(limit)) if limit else ""))

    def restore_map_version(self, app, version):
        """Makes an older version of the map current again, checks and routing included, as a new version."""
        return self._req("POST", "/api/v1/apps/" + urllib.parse.quote(app) + "/map/versions/" + str(int(version)) + "/restore")

    def get_map(self, app):
        """An app's latest agent map, with live numbers for each checkpoint."""
        return self._req("GET", "/api/v1/apps/" + urllib.parse.quote(app) + "/map")

    def upload_map(self, app, agent_map, branch=None):
        """Uploads a new version of an app's agent map: {"nodes": [...], "edges": [...], "checkpoints": [...]}.
        A branch other than the main one gets its own map, compared with main, and noted on its pull request."""
        return self._req("PUT", "/api/v1/apps/" + urllib.parse.quote(app) + "/map", agent_map, {"plures-branch": branch} if branch else None)

    def create_map_key(self, app, label=None):
        """A key that can only read and upload this app's map, for CI. The key is in the response once."""
        return self._req("POST", "/api/v1/apps/" + urllib.parse.quote(app) + "/map_keys", {"label": label} if label else {})

    def list_map_keys(self, app):
        return self._req("GET", "/api/v1/apps/" + urllib.parse.quote(app) + "/map_keys")

    def revoke_map_key(self, app, key_id):
        return self._req("DELETE", "/api/v1/apps/" + urllib.parse.quote(app) + "/map_keys/" + urllib.parse.quote(str(key_id)))

    def map_estimate(self, app, kind="map", case=None):
        """What the next map or drift fix will cost before it starts. A map: the Plures engine fee (per step of the
        app's map; the first map of each app is free) and Claude at cost if Plures runs it. A drift fix: paid by outcome,
        drift_fix.per_point_cents for each quality point it wins back, at most drift_fix.max_cents, Claude included. blocked says why it can't start."""
        q = "?for=" + urllib.parse.quote(kind) + ("&case=" + urllib.parse.quote(case) if case else "")
        return self._req("GET", "/api/v1/apps/" + urllib.parse.quote(app) + "/map_estimate" + q)

    def start_map_run(self, app):
        """Starts a map run where Plures runs Claude, for CI with no Anthropic key. npx plures map does this."""
        return self._req("POST", "/api/v1/apps/" + urllib.parse.quote(app) + "/map_runs", {})

    def list_map_runs(self, app):
        return self._req("GET", "/api/v1/apps/" + urllib.parse.quote(app) + "/map_runs")

    def map_progress(self, app, session, phase="reading", events=None, source="cli"):
        """While mapping, the files being read ([{"path": ...}]), shown live on the map page. File names only."""
        return self._req("POST", "/api/v1/apps/" + urllib.parse.quote(app) + "/map/progress", {"session": session, "phase": phase, "source": source, "events": events or []})

    def check_pr(self, app, check_id, branch=None, error=None):
        """After a branch with the check in it is pushed, Plures opens the pull request. Pass error if adding it failed."""
        body = {"error": error} if error else {"branch": branch}
        return self._req("POST", "/api/v1/apps/" + urllib.parse.quote(app) + "/checks/" + urllib.parse.quote(check_id) + "/pr", body)

    def map_workflow(self, app, branch="main"):
        """The GitHub Actions workflow that maps a repo on every push to its main branch."""
        url = self.base + "/api/v1/map_workflow?" + urllib.parse.urlencode({"app": app, "branch": branch})
        with urllib.request.urlopen(url, timeout=self.timeout) as r:
            return r.read().decode()

    # Map with GitHub: Plures adds a workflow to your repo by pull request and keeps the app's map
    # current on every push. Installing the Plures GitHub App needs a browser once (install_url).

    def github_repos(self):
        """Repos the Plures GitHub App can reach. installed is False until you install it at install_url."""
        return self._req("GET", "/api/v1/github/repos")

    def github_status(self, app):
        """Where an app's GitHub link stands: repo, pull request, mapping on, latest run, last map."""
        return self._req("GET", "/api/v1/apps/" + urllib.parse.quote(app) + "/github")

    def connect_github(self, app, repo):
        """Connects a repo ("owner/name"): sets its map key secret and opens the pull request."""
        return self._req("POST", "/api/v1/apps/" + urllib.parse.quote(app) + "/github", {"repo": repo})

    def run_github(self, app, update=False):
        """Map now: runs the app's map workflow on GitHub. update=True first updates an older workflow."""
        return self._req("POST", "/api/v1/apps/" + urllib.parse.quote(app) + "/github/run", {"update": True} if update else {})

    def turn_on_github(self, app):
        """Turns mapping on by merging the pull request. The repo's own rules (reviews, checks) still apply."""
        return self._req("POST", "/api/v1/apps/" + urllib.parse.quote(app) + "/github/merge", {})

    def disconnect_github(self, app):
        """Revokes the repo's map key. Delete the workflow file in the repo to stop runs."""
        return self._req("DELETE", "/api/v1/apps/" + urllib.parse.quote(app) + "/github")

    def set_checkpoint(self, app, checkpoint_id, status):
        """Marks a suggested check "added", "dismissed" or "suggested"."""
        return self._req("PATCH", "/api/v1/apps/" + urllib.parse.quote(app) + "/map/checkpoints/" + urllib.parse.quote(checkpoint_id), {"status": status})

    # Quality: people grade a sample of your agent's outputs against a rubric, and compare two
    # versions blind before you ship. Emails, phones, card numbers and SSNs are taken out first.

    def sample(self, rubric, output, input=None, app=None, metadata=None, force=None, version=None):
        """Send every output; the rubric's sample rate decides which ones people grade.
        version names what produced it, like "prompt v14", so a drop can be traced to a change."""
        body = {k: v for k, v in {"rubric": rubric, "output": output, "input": input, "version": version, "app": app, "metadata": metadata, "force": force}.items() if v is not None}
        return self._req("POST", "/api/v1/samples", body)

    def compare(self, release, a, b, input=None, question=None, app=None, verifiers=None):
        """A blind release check: a is the current version's output, b the new one's, for the same input."""
        body = {k: v for k, v in {"release": release, "a": a, "b": b, "input": input, "question": question, "app": app, "verifiers": verifiers}.items() if v is not None}
        return self._req("POST", "/api/v1/comparisons", body)

    def get_release(self, release, app=None):
        """How often people preferred the new version, with a 95% range and a verdict."""
        return self._req("GET", "/api/v1/releases/" + urllib.parse.quote(release) + ("?app=" + urllib.parse.quote(app) if app else ""))

    def rubric_suggestions(self, app):
        """Rubrics the Plures engine suggests for an app, from what graders found in its answers and from its agent map."""
        return self._req("GET", "/api/v1/apps/" + urllib.parse.quote(app) + "/rubric_suggestions")

    def list_rubrics(self, app=None):
        return self._req("GET", "/api/v1/rubrics" + ("?app=" + urllib.parse.quote(app) if app else ""))

    def create_rubric(self, name, question, options, sample_rate=None, verifiers=None, drift_points=None, instructions=None, webhook_url=None, app=None):
        """options are grades, best first, like ["Good", "Okay", "Bad"]. sample_rate 0.05 grades 5% of outputs."""
        body = {k: v for k, v in {"name": name, "question": question, "options": options, "sample_rate": sample_rate, "verifiers": verifiers,
                                   "drift_points": drift_points, "instructions": instructions, "webhook_url": webhook_url, "app": app}.items() if v is not None}
        return self._req("POST", "/api/v1/rubrics", body)

    def get_rubric(self, name, app=None):
        """A rubric and its quality: daily scores, this week against the four before, and whether it's drifting."""
        return self._req("GET", "/api/v1/rubrics/" + urllib.parse.quote(name) + ("?app=" + urllib.parse.quote(app) if app else ""))

    def update_rubric(self, name, app=None, **fields):
        return self._req("PATCH", "/api/v1/rubrics/" + urllib.parse.quote(name) + ("?app=" + urllib.parse.quote(app) if app else ""), fields)

    def delete_rubric(self, name, app=None):
        return self._req("DELETE", "/api/v1/rubrics/" + urllib.parse.quote(name) + ("?app=" + urllib.parse.quote(app) if app else ""))

    # Answer reviews: send each turn your assistant answers, with where it routed and what it
    # retrieved. Plures picks the ones worth a look and your team grades them. Free; don't let the
    # user wait on it.
    def log_turn(self, question, answer, intent=None, rerouted_to=None, retrieval=None, sources=None, refused=None,
                 session=None, channel=None, audio_url=None, intents=None, review=False, app=None, metadata=None):
        body = {"question": question, "answer": answer, "intent": intent, "rerouted_to": rerouted_to, "retrieval": retrieval,
                "sources": sources, "refused": refused, "session": session, "channel": channel, "audio_url": audio_url,
                "intents": intents, "review": review or None, "app": app, "metadata": metadata}
        return self._req("POST", "/api/v1/turns", {k: v for k, v in body.items() if v is not None})

    def grade_turn(self, turn_id, **grade):
        """intent_ok, right_intent, grounded (yes, partly, no, should_refuse, should_answer), complete, missed, fact, doc, note."""
        return self._req("POST", "/api/v1/turns/" + urllib.parse.quote(turn_id) + "/grade", grade)

    def turn_insights(self, app, days=None):
        return self._req("GET", "/api/v1/apps/" + urllib.parse.quote(app) + "/turns/insights" + ("?days=" + str(days) if days else ""))

    def export_turns(self, app, kind="qa", since=None):
        """Graded turns as eval data. kind: routes, qa ({question, must_cover, sources_only} or {question, unanswerable}) or missed."""
        q = {k: v for k, v in {"kind": kind, "since": since}.items() if v}
        h = {"authorization": "Bearer " + self.api_key, "user-agent": "plures-python/" + __version__}
        req = urllib.request.Request(self.base + "/api/v1/apps/" + urllib.parse.quote(app) + "/turns/export?" + urllib.parse.urlencode(q), headers=h)
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as r:
                return [json.loads(line) for line in r.read().decode().splitlines() if line.strip()]
        except urllib.error.HTTPError as e:
            try:
                err = json.loads(e.read()).get("error", {})
            except Exception:
                err = {}
            raise PluresError(err.get("message") or "HTTP %d" % e.code, e.code, err.get("type") or "api_error")

    def export_graded(self, rubric, app=None, since=None):
        """Graded samples as a list of dicts (input, output, grade, score, agreement), for fine tuning or evals."""
        q = {k: v for k, v in {"app": app or self.app, "since": since}.items() if v}
        h = {"authorization": "Bearer " + self.api_key, "user-agent": "plures-python/" + __version__}
        req = urllib.request.Request(self.base + "/api/v1/rubrics/" + urllib.parse.quote(rubric) + "/export" + ("?" + urllib.parse.urlencode(q) if q else ""), headers=h)
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as r:
                return [json.loads(line) for line in r.read().decode().splitlines() if line.strip()]
        except urllib.error.HTTPError as e:
            try:
                err = json.loads(e.read()).get("error", {})
            except Exception:
                err = {}
            raise PluresError(err.get("message", "HTTP %d" % e.code), e.code, err.get("type", "api_error"))

    def balance(self):
        """Your prepaid credit for live tasks, in US cents: available_cents, held_cents and auto_topup.
        A live task that could cost more than available_cents raises PluresError with type insufficient_credits."""
        return self._req("GET", "/api/v1/balance")

    def cancel_task(self, task_id):
        return self._req("POST", "/api/v1/tasks/" + urllib.parse.quote(task_id) + "/cancel")

    def wait_for(self, task_id, timeout=600, interval=3):
        """Polls until the task is settled. Prefer webhooks in production."""
        end = time.time() + timeout
        while True:
            t = self.get_task(task_id)
            if t["status"] != "pending" or time.time() > end:
                return t
            time.sleep(interval)

    def check(self, check_id, data=None, timeout=600, idempotency_key=None, **overrides):
        """Runs a check from your app's map and waits for the decision. Send the data by name; the
        check saved on Plures supplies the question, options, which fields people see, who decides,
        how often and the timeout. Keyword arguments override them for this call (question, options,
        verifiers, team, route, always, sample, timeout). result["answer"] is the option to act on:
        what people chose, the first option when no check was needed or it timed out set to go
        ahead, and None when it timed out set to hold."""
        headers = {"idempotency-key": idempotency_key} if idempotency_key else None
        t = self._req("POST", "/api/v1/checks/" + urllib.parse.quote(check_id), {"data": data or {}, **overrides}, headers)
        final = t if t["status"] != "pending" else self.wait_for(t["id"], timeout=timeout)
        labels = {o["id"]: o["label"] for o in final["options"]}
        first = final["options"][0]["label"] if final["options"] else None
        timed_out = final["status"] in ("expired", "pending")
        if final["status"] == "completed":
            answer = labels.get((final.get("result") or {}).get("answer"), (final.get("result") or {}).get("answer"))
        elif final["status"] == "skipped" or (timed_out and t.get("on_timeout") == "proceed"):
            answer = first
        else:
            answer = None
        return {**final, "check": t.get("check"), "on_timeout": t.get("on_timeout"), "kept_private": t.get("kept_private", []),
                "skipped_because": t.get("skipped_because"), "answer": answer, "checked": final["status"] != "skipped", "timed_out": timed_out}

    def verify(self, question, options=None, timeout=600, idempotency_key=None, **fields):
        """Creates a task and waits for people to answer it."""
        t = self.create_task(question, options, idempotency_key=idempotency_key, **fields)
        return t if t["status"] != "pending" else self.wait_for(t["id"], timeout=timeout)

    def judge(self, question, format="accept", timeout=600, idempotency_key=None, **fields):
        """Asks a panel for their judgment and waits: no fixed right answer.

        format: "accept" (yes, changes, no), "compare" (pass compare={"a": ..., "b": ...}),
        "rate" (1 to 5), "flaws" (none, flaw) or "custom" (pass options). Add rubric and
        reasons. The result has contested, reasons, and mean and spread for "rate".
        """
        return self.verify(question, fields.pop("options", None), timeout=timeout, idempotency_key=idempotency_key,
                           kind="judgment", format=format, **fields)

    def signoff(self, question, timeout=600, idempotency_key=None, **fields):
        """Coming soon (test keys now; live keys get an error). One top rated verified person approves or rejects, after a fresh
        Face ID, fingerprint or Touch ID check, and says why. result["signoff"] says who signed."""
        return self.verify(question, None, timeout=timeout, idempotency_key=idempotency_key,
                           kind="judgment", format="signoff", **fields)


def verify_webhook(raw_body, signature_header, secret, tolerance=300):
    """Checks the Plures-Signature header and returns the parsed event.

    raw_body must be the exact bytes or string received. Raises ValueError if invalid.
    """
    if isinstance(raw_body, bytes):
        raw_body = raw_body.decode()
    parts = dict(p.split("=", 1) for p in (signature_header or "").split(",") if "=" in p)
    try:
        t = int(parts["t"])
        v1 = parts["v1"]
    except (KeyError, ValueError):
        raise ValueError("Missing Plures-Signature header")
    if abs(time.time() - t) > tolerance:
        raise ValueError("Webhook timestamp is too old")
    expected = hmac.new(secret.encode(), ("%d.%s" % (t, raw_body)).encode(), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected, v1):
        raise ValueError("Webhook signature does not match")
    return json.loads(raw_body)
