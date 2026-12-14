import test from 'node:test';
import assert from 'node:assert/strict';

import { parseAccountName, parsePostListing, parseSubredditListing } from '../src/infrastructure/reddit/redditResponse';

const postData = {
  id: 'abc',
  title: 'Title',
  selftext: 'Body',
  author: 'alice',
  score: 10,
  created_utc: 1,
  num_comments: 1
};

test('parses subreddit listings and pagination cursors', () => {
  const result = parseSubredditListing({
    data: {
      after: 't3_next',
      children: [{ kind: 't3', data: postData }]
    }
  });

  assert.equal(result.after, 't3_next');
  assert.deepEqual(result.posts, [{
    id: 'abc',
    title: 'Title',
    selftext: 'Body',
    author: 'alice',
    score: 10,
    created_utc: 1,
    num_comments: 1
  }]);
});

test('parses posts with nested replies and ignores non-comment children', () => {
  const result = parsePostListing([
    { data: { children: [{ kind: 't3', data: postData }] } },
    {
      data: {
        children: [
          { kind: 'more', data: {} },
          {
            kind: 't1',
            data: {
              id: 'c1',
              author: 'bob',
              body: 'root',
              score: 2,
              replies: {
                data: {
                  children: [{
                    kind: 't1',
                    data: { id: 'c2', author: 'carol', body: 'child', score: 1, replies: '' }
                  }]
                }
              }
            }
          }
        ]
      }
    }
  ]);

  assert.equal(result.post.id, 'abc');
  assert.equal(result.comments.length, 1);
  assert.equal(result.comments[0].replies[0].body, 'child');
});

test('rejects malformed listings and reads account names', () => {
  assert.throws(() => parseSubredditListing({}), /Reddit 列表/);
  assert.throws(() => parsePostListing([{}, {}]), /Reddit 列表|children/);
  assert.equal(parseAccountName({ name: 'alice' }), 'alice');
  assert.equal(parseAccountName({}), null);
});
