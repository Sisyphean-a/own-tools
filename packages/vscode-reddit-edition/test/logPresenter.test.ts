import test from 'node:test';
import assert from 'node:assert/strict';

import { LogPresenter } from '../src/presentation/logPresenter';
import type { RedditPost, TranslatedPost } from '../src/domain';

const post: RedditPost = {
  id: 'abc123',
  title: 'Original title',
  selftext: 'Original body',
  author: 'alice',
  score: 42,
  created_utc: 1_700_000_000,
  num_comments: 2
};

const translated: TranslatedPost = {
  title: '翻译标题',
  selftext: '翻译正文',
  comments: [
    {
      author: 'bob',
      body: '父评论',
      replies: [
        { author: 'carol', body: '子评论', replies: [] }
      ]
    }
  ]
};

test('renders a log-like header and nested comment numbering', () => {
  const output = new LogPresenter(80).render(post, translated, 'deepseek');

  assert.match(output, /TIMESTAMP: .* \| REF: abc123 \| 翻译源: DEEPSEEK/);
  assert.match(output, /标题: 翻译标题/);
  assert.match(output, /作者: alice \| 评分: 42 \| 评论: 2/);
  assert.match(output, /> #01 bob/);
  assert.match(output, /#01\.1 carol/);
  assert.match(output, /END OF LOG/);
});

test('wraps long comment bodies to the configured width', () => {
  const output = new LogPresenter(10).render(post, {
    title: '标题',
    selftext: '',
    comments: [
      { author: 'bob', body: 'abcdefghij klmnopqrst', replies: [] }
    ]
  });

  const bodyLines = output
    .split('\n')
    .filter((line) => line.startsWith('  ') && /[a-z]/.test(line));

  assert.deepEqual(bodyLines.map((line) => line.trim()), ['abcdefghij', 'klmnopqrst']);
});
