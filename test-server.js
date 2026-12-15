import http from 'http';

http.createServer((req,res)=>{
  res.writeHead(200, {'Content-Type': 'text/plain'});
  res.end('OK - Server working!');
}).listen(3002, '127.0.0.1', ()=>{
  console.log('Server running on http://127.0.0.1:3002');
});