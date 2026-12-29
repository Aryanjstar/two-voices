"""Working speech-to-text request. Usage: python3 stt.py clip.wav [mai-transcribe-2]
Uses the az login on this computer. The real worker must use its managed identity, not a key."""
import subprocess,json,sys,time,re
EP=subprocess.run("az cognitiveservices account show -n ch-talk-speech -g rg-ch-talk --query properties.endpoint -o tsv 2>/dev/null",shell=True,capture_output=True,text=True).stdout.strip()
KEY=subprocess.run("az cognitiveservices account keys list -n ch-talk-speech -g rg-ch-talk --query key1 -o tsv 2>/dev/null",shell=True,capture_output=True,text=True).stdout.strip()
def stt(path,model='mai-transcribe-2.5',locales=None):
    d={"enhancedMode":{"enabled":True,"model":model,"modelOptions":{"timestamps":"word"}}} if model else {}
    if locales: d["locales"]=locales
    t=time.time()
    r=subprocess.run(["curl","-sS","-m","60","-K","-","-F",f"audio=@{path}","--form-string","definition="+json.dumps(d),EP+"speechtotext/transcriptions:transcribe?api-version=2025-10-15"],input=f'header = "Ocp-Apim-Subscription-Key: {KEY}"\n',capture_output=True,text=True)
    try:j=json.loads(r.stdout)
    except Exception:j={"raw":r.stdout[:300],"err":r.stderr[:200]}
    return j,time.time()-t
if __name__=="__main__":
    j,s=stt(sys.argv[1],sys.argv[2] if len(sys.argv)>2 else "mai-transcribe-2")
    print(f"{s:.1f}s",json.dumps(j,ensure_ascii=False,indent=1))
