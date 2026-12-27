from django.contrib.auth.models import User
from django.db import IntegrityError, transaction
from django.test import Client, TestCase, override_settings

from .models import Conversation, Message

PASSWORD = 'StrongPass123'


@override_settings(PASSWORD_HASHERS=['django.contrib.auth.hashers.MD5PasswordHasher'])
class MessagingTestBase(TestCase):
    def setUp(self):
        self.client = Client()
        self.sheriff = User.objects.create_user(username='sheriff', email='s@example.com', password=PASSWORD)
        self.admin = User.objects.create_user(username='admin', email='ad@example.com', password=PASSWORD)
        self.hari = User.objects.create_user(username='hari', email='h@example.com', password=PASSWORD)
        self.zodo = User.objects.create_user(username='zodo', email='z@example.com', password=PASSWORD)

    def login(self, username):
        self.client.login(username=username, password=PASSWORD)

    def post_json(self, url, data):
        return self.client.post(url, data=data, content_type='application/json')

    def start(self, username, target_username):
        self.login(username)
        res = self.post_json('/api/conversations/', {'username': target_username})
        self.assertIn(res.status_code, (200, 201), res.content)
        return res.json()['conversation']['id']

    def send(self, username, conversation_id, content):
        self.login(username)
        return self.post_json(f'/api/conversations/{conversation_id}/messages/', {'content': content})


class MessagingAuthTests(MessagingTestBase):
    def test_all_endpoints_require_authentication(self):
        cid = Conversation.objects.create(
            participant_a=self.sheriff, participant_b=self.admin
        ).id
        self.assertEqual(self.client.get('/api/conversations/').status_code, 401)
        self.assertEqual(self.post_json('/api/conversations/', {'username': 'admin'}).status_code, 401)
        self.assertEqual(self.client.get('/api/conversations/search/?q=a').status_code, 401)
        self.assertEqual(self.client.get('/api/conversations/unread/').status_code, 401)
        self.assertEqual(self.client.get('/api/conversations/users/').status_code, 401)
        self.assertEqual(self.client.get(f'/api/conversations/{cid}/').status_code, 401)
        self.assertEqual(self.client.get(f'/api/conversations/{cid}/messages/').status_code, 401)
        self.assertEqual(
            self.post_json(f'/api/conversations/{cid}/messages/', {'content': 'hi'}).status_code, 401
        )
        self.assertEqual(self.post_json(f'/api/conversations/{cid}/read/', {}).status_code, 401)
        self.assertEqual(Message.objects.count(), 0)


class ConversationCreationTests(MessagingTestBase):
    def test_create_get_or_create_and_order_participants(self):
        self.login('sheriff')
        res = self.post_json('/api/conversations/', {'username': 'admin'})
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertTrue(data['created'])
        convo_id = data['conversation']['id']
        convo = Conversation.objects.get(pk=convo_id)
        self.assertLess(convo.participant_a_id, convo.participant_b_id)
        self.assertEqual(data['conversation']['other_user']['username'], 'admin')

        again = self.post_json('/api/conversations/', {'username': 'ADMIN'})
        self.assertEqual(again.json()['conversation']['id'], convo_id)
        self.assertFalse(again.json()['created'])
        self.login('admin')
        reverse = self.post_json('/api/conversations/', {'username': 'sheriff'})
        self.assertEqual(reverse.json()['conversation']['id'], convo_id)
        self.assertEqual(reverse.json()['conversation']['other_user']['username'], 'sheriff')
        self.assertEqual(Conversation.objects.count(), 1)

        self.login('sheriff')
        by_id = self.post_json('/api/conversations/', {'user_id': self.hari.id})
        self.assertEqual(by_id.status_code, 200)
        self.assertEqual(by_id.json()['conversation']['other_user']['username'], 'hari')
        self.assertEqual(Conversation.objects.count(), 2)

    def test_rejects_self_unknown_and_invalid_payloads(self):
        self.login('sheriff')
        self.assertEqual(self.post_json('/api/conversations/', {'username': 'sheriff'}).status_code, 400)
        self.assertEqual(self.post_json('/api/conversations/', {'user_id': self.sheriff.id}).status_code, 400)
        self.assertEqual(self.post_json('/api/conversations/', {'username': 'nobody'}).status_code, 404)
        self.assertEqual(self.post_json('/api/conversations/', {'user_id': 999999}).status_code, 404)
        self.assertEqual(self.client.post('/api/conversations/', data='not json', content_type='application/json').status_code, 400)
        self.assertEqual(self.post_json('/api/conversations/', []).status_code, 400)
        self.assertEqual(self.post_json('/api/conversations/', {}).status_code, 400)
        self.assertEqual(self.post_json('/api/conversations/', {'user_id': '1'}).status_code, 400)
        self.assertEqual(self.post_json('/api/conversations/', {'username': '   '}).status_code, 400)
        self.assertEqual(Conversation.objects.count(), 0)
        self.assertEqual(Conversation.objects.filter(participant_a=self.sheriff).count(), 0)

    def test_database_enforces_unique_ordered_pair(self):
        Conversation.objects.create(participant_a=self.sheriff, participant_b=self.admin)
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                Conversation.objects.create(participant_a=self.sheriff, participant_b=self.admin)
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                Conversation.objects.create(participant_a=self.admin, participant_b=self.sheriff)
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                Conversation.objects.create(participant_a=self.sheriff, participant_b=self.sheriff)


class ConversationIsolationTests(MessagingTestBase):
    def test_membership_isolation_and_persistence_four_users(self):
        sa = self.start('sheriff', 'admin')
        hz = self.start('hari', 'zodo')
        self.assertNotEqual(sa, hz)

        self.assertEqual(self.send('sheriff', sa, 'hello admin').status_code, 201)
        self.assertEqual(self.send('admin', sa, 'hello sheriff').status_code, 201)
        self.assertEqual(self.send('hari', hz, 'hello zodo').status_code, 201)
        self.assertEqual(self.send('zodo', hz, 'hello hari').status_code, 201)

        for username, own_id, other_id in (
            ('sheriff', sa, hz), ('admin', sa, hz), ('hari', hz, sa), ('zodo', hz, sa),
        ):
            self.login(username)
            listing = self.client.get('/api/conversations/').json()
            ids = [c['id'] for c in listing['conversations']]
            self.assertEqual(ids, [own_id])
            self.assertNotIn(other_id, ids)
            self.assertEqual(self.client.get(f'/api/conversations/{other_id}/').status_code, 403)
            self.assertEqual(self.client.get(f'/api/conversations/{other_id}/messages/').status_code, 403)
            self.assertEqual(
                self.post_json(f'/api/conversations/{other_id}/messages/', {'content': 'intrude'}).status_code, 403
            )
            self.assertEqual(self.post_json(f'/api/conversations/{other_id}/read/', {}).status_code, 403)
            missing = self.client.get('/api/conversations/999999/').status_code
            self.assertEqual(missing, 404)

        # Persisted content for both sides, in order, isolated to each pair.
        self.login('sheriff')
        msgs = self.client.get(f'/api/conversations/{sa}/messages/').json()['messages']
        self.assertEqual([m['content'] for m in msgs], ['hello admin', 'hello sheriff'])
        self.assertEqual([m['is_self'] for m in msgs], [True, False])
        self.login('zodo')
        msgs = self.client.get(f'/api/conversations/{hz}/messages/').json()['messages']
        self.assertEqual([m['content'] for m in msgs], ['hello zodo', 'hello hari'])
        self.assertEqual({m['conversation_id'] for m in msgs}, {hz})
        self.assertEqual(Message.objects.filter(content='intrude').count(), 0)

    def test_db_rejects_non_participant_message_sender(self):
        convo = Conversation.objects.create(participant_a=self.sheriff, participant_b=self.admin)
        with self.assertRaises(ValueError):
            Message.objects.create(conversation=convo, sender=self.hari, content='sneaky')
        with self.assertRaises(ValueError):
            Message.objects.create(conversation=convo, sender=self.zodo, content='sneaky')
        good = Message.objects.create(conversation=convo, sender=self.admin, content='ok')
        self.assertEqual(good.pk is not None, True)
        self.assertEqual(Message.objects.count(), 1)


class MessageSendAndReadTests(MessagingTestBase):
    def setUp(self):
        super().setUp()
        self.cid = Conversation.objects.create(participant_a=self.sheriff, participant_b=self.admin).id

    def test_send_validates_content_and_trims(self):
        self.login('sheriff')
        bad_payloads = [
            {'content': ''},
            {'content': '   '},
            {'content': 123},
            {'content': None},
            {'content': ['hi']},
            {'content': 'x' * 2001},
            {},
        ]
        for payload in bad_payloads:
            res = self.post_json(f'/api/conversations/{self.cid}/messages/', payload)
            self.assertEqual(res.status_code, 400, msg=str(payload))
            self.assertIn('error', res.json())
        self.assertEqual(Message.objects.count(), 0)

        res = self.post_json(f'/api/conversations/{self.cid}/messages/', {'content': '  hi <b>there</b>\nline2  '})
        self.assertEqual(res.status_code, 201)
        message = res.json()['message']
        self.assertEqual(message['content'], 'hi <b>there</b>\nline2')
        self.assertTrue(message['is_self'])
        self.assertFalse(message['is_read'])
        self.assertEqual(message['sender']['username'], 'sheriff')
        self.assertEqual(message['conversation_id'], self.cid)

        max_ok = self.post_json(f'/api/conversations/{self.cid}/messages/', {'content': 'y' * 2000})
        self.assertEqual(max_ok.status_code, 201)
        self.assertEqual(len(max_ok.json()['message']['content']), 2000)
        self.assertEqual(Message.objects.count(), 2)

        invalid_json = self.client.post(
            f'/api/conversations/{self.cid}/messages/', data='{bad', content_type='application/json'
        )
        self.assertEqual(invalid_json.status_code, 400)
        self.assertEqual(Message.objects.count(), 2)

    def test_unread_counts_and_mark_read_flow(self):
        m1 = self.send('sheriff', self.cid, 'first').json()['message']
        self.send('sheriff', self.cid, 'second')

        # Sender has no unread messages of their own.
        self.login('sheriff')
        listing = self.client.get('/api/conversations/').json()
        self.assertEqual(listing['total_unread_count'], 0)
        self.assertEqual(listing['conversations'][0]['unread_count'], 0)
        unread = self.client.get('/api/conversations/unread/').json()
        self.assertEqual(unread['unread_count'], 0)

        # Recipient sees 2 unread, last message is latest.
        self.login('admin')
        listing = self.client.get('/api/conversations/').json()
        self.assertEqual(listing['total_unread_count'], 2)
        convo = listing['conversations'][0]
        self.assertEqual(convo['unread_count'], 2)
        self.assertEqual(convo['last_message']['content'], 'second')
        self.assertEqual(self.client.get(f'/api/conversations/{self.cid}/').json()['conversation']['unread_count'], 2)
        unread = self.client.get('/api/conversations/unread/').json()
        self.assertEqual(unread['unread_count'], 2)
        self.assertEqual(unread['conversations'], {str(self.cid): 2})

        res = self.post_json(f'/api/conversations/{self.cid}/read/', {})
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()['marked_read'], 2)
        self.assertEqual(res.json()['unread_count'], 0)
        self.assertEqual(Message.objects.filter(pk=m1['id']).first().is_read, True)
        self.assertIsNotNone(Message.objects.filter(pk=m1['id']).first().read_at)
        listing = self.client.get('/api/conversations/').json()
        self.assertEqual(listing['total_unread_count'], 0)
        msgs = self.client.get(f'/api/conversations/{self.cid}/messages/').json()['messages']
        self.assertTrue(all(m['is_read'] and m['read_at'] for m in msgs))

        # Admin replies, sheriff gets exactly one unread; admin's read call does not mark own message.
        self.send('admin', self.cid, 'reply')
        self.login('sheriff')
        self.assertEqual(self.client.get('/api/conversations/').json()['total_unread_count'], 1)
        res = self.post_json(f'/api/conversations/{self.cid}/read/', {})
        self.assertEqual(res.json()['marked_read'], 1)
        admin_msg = Message.objects.get(content='reply')
        self.assertTrue(admin_msg.is_read)
        # Sheriff's own earlier messages were already read by admin; sending own msg stays unread until admin reads.
        self.send('sheriff', self.cid, 'own after')
        own = Message.objects.get(content='own after')
        self.assertFalse(own.is_read)
        self.post_json(f'/api/conversations/{self.cid}/read/', {})
        own.refresh_from_db()
        self.assertFalse(own.is_read)
        self.login('admin')
        self.assertEqual(self.client.get('/api/conversations/').json()['total_unread_count'], 1)
        self.assertEqual(self.post_json(f'/api/conversations/{self.cid}/read/', {}).json()['marked_read'], 1)
        own.refresh_from_db()
        self.assertTrue(own.is_read)

    def test_cursor_pagination_and_conversation_ordering(self):
        ids = []
        for i in range(4):
            ids.append(self.send('sheriff', self.cid, f'msg {i}').json()['message']['id'])
        self.login('admin')
        all_msgs = self.client.get(f'/api/conversations/{self.cid}/messages/').json()['messages']
        self.assertEqual([m['id'] for m in all_msgs], ids)
        after = self.client.get(f'/api/conversations/{self.cid}/messages/?after={ids[1]}').json()['messages']
        self.assertEqual([m['id'] for m in after], ids[2:])
        after = self.client.get(f'/api/conversations/{self.cid}/messages/?after={ids[-1]}').json()['messages']
        self.assertEqual(after, [])
        # Garbage cursor is ignored rather than crashing.
        self.assertEqual(
            len(self.client.get(f'/api/conversations/{self.cid}/messages/?after=abc').json()['messages']), 4
        )

        other = Conversation.objects.create(participant_a=self.admin, participant_b=self.hari).id
        self.send('admin', other, 'to hari')
        # Admin's list puts the recently active conversation first.
        self.login('admin')
        rows = self.client.get('/api/conversations/').json()['conversations']
        self.assertEqual([c['id'] for c in rows], [other, self.cid])
        self.assertEqual(rows[0]['other_user']['username'], 'hari')
        self.assertEqual(rows[1]['other_user']['username'], 'sheriff')
        # Sending bumps the conversation back to the top for both members.
        self.send('sheriff', self.cid, 'bump')
        self.login('admin')
        rows = self.client.get('/api/conversations/').json()['conversations']
        self.assertEqual([c['id'] for c in rows], [self.cid, other])


class SearchAndDirectoryTests(MessagingTestBase):
    def test_conversation_search_and_user_directory(self):
        sa = Conversation.objects.create(participant_a=self.sheriff, participant_b=self.admin).id
        sh = Conversation.objects.create(participant_a=self.sheriff, participant_b=self.hari).id
        Message.objects.create(conversation_id=sa, sender=self.sheriff, content='alpha')
        Message.objects.create(conversation_id=sh, sender=self.sheriff, content='beta')

        self.login('sheriff')
        rows = self.client.get('/api/conversations/?q=adm').json()['conversations']
        self.assertEqual([c['id'] for c in rows], [sa])
        rows = self.client.get('/api/conversations/search/?q=har').json()['conversations']
        self.assertEqual([c['id'] for c in rows], [sh])
        self.assertEqual(self.client.get('/api/conversations/search/').json()['conversations'], [])
        self.assertEqual(self.client.get('/api/conversations/?q=zzz').json()['conversations'], [])

        # Search never returns a conversation the caller is not part of.
        hz = Conversation.objects.create(participant_a=self.hari, participant_b=self.zodo).id
        self.login('sheriff')
        rows = self.client.get('/api/conversations/?q=zodo').json()['conversations']
        self.assertNotIn(hz, [c['id'] for c in rows])
        self.assertEqual(self.client.get(f'/api/conversations/{hz}/messages/').status_code, 403)

        # Directory excludes self and reports existing conversation ids.
        self.login('sheriff')
        users = self.client.get('/api/conversations/users/').json()['users']
        usernames = {u['username'] for u in users}
        self.assertNotIn('sheriff', usernames)
        self.assertEqual(usernames, {'admin', 'hari', 'zodo'})
        by_name = {u['username']: u for u in users}
        self.assertEqual(by_name['admin']['conversation_id'], sa)
        self.assertEqual(by_name['hari']['conversation_id'], sh)
        self.assertIsNone(by_name['zodo']['conversation_id'])

        filtered = self.client.get('/api/conversations/users/?q=zod').json()['users']
        self.assertEqual([u['username'] for u in filtered], ['zodo'])
        self.assertEqual(self.client.get('/api/conversations/users/?q=admin').status_code, 200)


class MessagingCsrfTests(MessagingTestBase):
    def test_csrf_enforced_for_state_changes(self):
        csrf_client = Client(enforce_csrf_checks=True)
        self.assertTrue(csrf_client.login(username='sheriff', password=PASSWORD))
        csrf_client.get('/messages/')
        token = csrf_client.cookies['csrftoken'].value

        # Missing CSRF header is rejected before any write happens.
        denied = csrf_client.post(
            '/api/conversations/', data='{"username":"admin"}', content_type='application/json'
        )
        self.assertEqual(denied.status_code, 403)
        self.assertEqual(Conversation.objects.count(), 0)

        allowed = csrf_client.post(
            '/api/conversations/', data='{"username":"admin"}', content_type='application/json',
            HTTP_X_CSRFTOKEN=token,
        )
        self.assertEqual(allowed.status_code, 200)
        cid = allowed.json()['conversation']['id']

        denied_msg = csrf_client.post(
            f'/api/conversations/{cid}/messages/', data='{"content":"hi"}', content_type='application/json'
        )
        self.assertEqual(denied_msg.status_code, 403)
        self.assertEqual(Message.objects.count(), 0)

        allowed_msg = csrf_client.post(
            f'/api/conversations/{cid}/messages/', data='{"content":"hi"}', content_type='application/json',
            HTTP_X_CSRFTOKEN=token,
        )
        self.assertEqual(allowed_msg.status_code, 201)
        self.assertEqual(Message.objects.count(), 1)

        denied_read = csrf_client.post(f'/api/conversations/{cid}/read/', data='{}', content_type='application/json')
        self.assertEqual(denied_read.status_code, 403)
        allowed_read = csrf_client.post(
            f'/api/conversations/{cid}/read/', data='{}', content_type='application/json',
            HTTP_X_CSRFTOKEN=token,
        )
        self.assertEqual(allowed_read.status_code, 200)
