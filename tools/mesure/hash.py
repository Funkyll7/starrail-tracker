import sys
def h(s):
    h1=5381; h2=h1
    i=0
    while i < len(s):
        h1=((h1<<5)+h1 ^ ord(s[i])) & 0xffffffff
        if i==len(s)-1: break
        h2=((h2<<5)+h2 ^ ord(s[i+1])) & 0xffffffff
        i+=2
    r=(h1 + (h2*1566083941)) & 0xffffffff
    return r-(1<<32) if r>=1<<31 else r
if __name__=='__main__':
    for s in sys.argv[1:]: print(s, h(s))
