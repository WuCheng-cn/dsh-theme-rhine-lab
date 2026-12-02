(function(){try{
var rev=String(Date.now());
var head=document.head||document.documentElement;
if(!document.querySelector('link[data-rhine-css]')){var l=document.createElement('link');l.rel='stylesheet';l.setAttribute('data-rhine-css','1');l.href='/dsh-rhine/theme.css?v='+rev;head.appendChild(l);}
var body=document.body||head;
if(!document.querySelector('script[data-rhine-js]')){var s=document.createElement('script');s.setAttribute('data-rhine-js','1');s.src='/dsh-rhine/theme.js?v='+rev;s.onerror=function(){};body.appendChild(s);}
}catch(e){}})();