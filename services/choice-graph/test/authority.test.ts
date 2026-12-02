import assert from "node:assert/strict";
import test from "node:test";
import { generateKeyPair, SignJWT } from "jose";
import { choiceGraphVerifier, digestBody, signChoiceGraphRequest } from "../src/authority.ts";
import { createChoiceGraphGateway } from "../src/gateway.ts";

const issuer = "https://books.example";
const audience = "narrata-choice-graph";
const publicationId = "a".repeat(64);
const authorUrl = "https://graph.example/choice-graph/v1/work/" + publicationId + "/author";
const cursor = "commit:" + "b".repeat(64);
const readerUrl = "https://graph.example/choice-graph/v1/work/" + publicationId + "/reader/execution/" + cursor;

test("graph grants bind the issuer, audience, actor, action, target, method and bytes", async () => {
  const { privateKey, publicKey } = await generateKeyPair("ES256");
  const verify = choiceGraphVerifier({ key: publicKey, issuer, audience });
  const author = await signChoiceGraphRequest({ key: privateKey, issuer, audience }, new Request(authorUrl), "read-author", "author-1");
  const read = (url: string, token: string, method = "GET") => new Request(url, {
    method, headers: { Authorization: "Bearer " + token },
  });
  assert.deepEqual(await verify(read(authorUrl, author), "read-author"), { subject: "author-1" });
  assert.equal(await verify(read(authorUrl, author), "read-reader"), undefined);
  assert.equal(await verify(read(readerUrl, author), "read-author"), undefined);
  assert.equal(await verify(read(authorUrl + "?limit=1", author), "read-author"), undefined);
  assert.equal(await verify(read(authorUrl, author, "PUT"), "read-author"), undefined);
  const wrongAudience = choiceGraphVerifier({ key: publicKey, issuer, audience: "different-service" });
  assert.equal(await wrongAudience(read(authorUrl, author), "read-author"), undefined);
  const old = Math.floor(Date.now() / 1000) - 1000;
  const expired = await new SignJWT({
    method: "GET", target: new URL(authorUrl).pathname, action: "read-author",
  }).setProtectedHeader({ alg: "ES256", typ: "narrata-choice-graph+jwt" })
    .setIssuer(issuer).setAudience(audience).setSubject("author-1").setIssuedAt(old).setExpirationTime(old + 60).sign(privateKey);
  assert.equal(await verify(read(authorUrl, expired), "read-author"), undefined);
  const body = new TextEncoder().encode("{}");
  const put = await signChoiceGraphRequest({ key: privateKey, issuer, audience },
    new Request(readerUrl, { method: "PUT" }), "record-map", "reader-1", body);
  assert.deepEqual(await verify(read(readerUrl, put, "PUT"), "record-map"), { subject: "reader-1", bodyDigest: digestBody(body) });
});

test("the same-origin gateway derives a proof from the current host session", async () => {
  const { privateKey, publicKey } = await generateKeyPair("ES256");
  const verify = choiceGraphVerifier({ key: publicKey, issuer, audience });
  const headers = { cookie: "session=host-session", authorization: "Bearer browser-token", "x-account-id": "forged" };
  const viewer = new URL(readerUrl);
  viewer.hostname = "books.example";
  let active = true;
  const gateway = createChoiceGraphGateway({
    upstream: "https://graph.example", signer: { key: privateKey, issuer, audience },
    authorize: async (request, access) => {
      assert.equal(access.kind, "reader");
      return active && request.headers.get("cookie") === headers.cookie ? "reader-1" : undefined;
    },
    request: async (url, init) => {
      const request = new Request(url, init);
      assert.equal(request.url, readerUrl);
      assert.equal(request.headers.has("cookie"), false);
      assert.equal(request.headers.has("x-account-id"), false);
      assert.deepEqual(await verify(request, "read-reader"), { subject: "reader-1" });
      return Response.json({ available: true }, { headers: {
        "set-cookie": "upstream=value", "cache-control": "public, max-age=600",
      } });
    },
  });
  const response = await gateway(new Request(viewer, { headers }));
  assert.equal(response?.status, 200);
  assert.equal(response.headers.has("set-cookie"), false);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  active = false;
  assert.equal((await gateway(new Request(viewer, { headers })))?.status, 401);
});
