// Create User
curl -b cookies.txt -X POST http://localhost:3004/api/admin/new-user -H "Content-Type: application/json" -d '{"email": "lucasmace4130@gmail.com", "password": "password", "fullName": "Lucas Mace", "permissions": "1000000000000000"}'

// Login is a cookie: -c saves it to cookies.txt, -b sends it with later requests.

// Login Attempt
curl -c cookies.txt -X POST http://localhost:3004/api/admin/login-attempt -H "Content-Type: application/json" -d '{"email": "lucasmace4130@gmail.com", "password": "password"}'

// New Post
curl -b cookies.txt -X POST http://localhost:3004/api/admin/new-post -H "Content-Type: application/json" -d '{"title": "todays the day", "content": "Can you belive it. No question mark."}'

// Who am I logged in as?
curl -b cookies.txt http://localhost:3004/api/admin/me

// Log out
curl -b cookies.txt -c cookies.txt -X POST http://localhost:3004/api/admin/logout
